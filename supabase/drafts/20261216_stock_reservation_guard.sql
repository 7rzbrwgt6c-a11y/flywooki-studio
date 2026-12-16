-- FSM CLIENT / shared stock reservation guard
-- LOCAL-ONLY DRAFT / NOT A PRODUCTION MIGRATION.
--
-- Preconditions:
--   - FSM DDL baseline restored locally;
--   - 20261207100000_store_private_stage1a.sql applied locally;
--   - 20261215_stage1a_review_patch.sql applied locally;
--   - 20261216_stage1a_relational_integrity_patch.sql applied locally.
--
-- Purpose:
--   - keep FSM ADMIN and FSM CLIENT on the same fsm.stock_operations ledger;
--   - make the existing stock trigger account for active store reservations;
--   - serialize reservation changes and stock issues with the exact same
--     owner_id + product_id advisory transaction lock.
--
-- SECURITY:
--   - trigger functions are SECURITY DEFINER owned by postgres so they can
--     read store_private despite its schema/table privileges being revoked;
--   - search_path is empty and every object is schema-qualified;
--   - authenticated JWT calls must match NEW.owner_id to auth.uid();
--   - service_role is allowed only as a trusted server-side JWT role;
--   - direct client privileges on store_private are NOT granted.
--
-- This file does not create checkout/fulfillment RPCs. The only approved way
-- to mutate reservations in a production application must be reviewed,
-- server-side, transactional functions that update reservations and stock
-- operations atomically.
--
-- DO NOT APPLY TO PRODUCTION.

begin;

-- Replace the stock trigger function while preserving its existing trigger.
-- Keep idempotent operations from being re-evaluated as a second stock issue:
-- FSM ADMIN performs safe retry/reconciliation of stock operation POSTs.
create or replace function fsm.check_stock_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_auth_uid uuid := auth.uid();
  v_current_stock bigint := 0;
  v_active_reserved bigint := 0;
begin
  -- Enforce tenant identity even though this trigger now runs as its owner.
  if v_jwt_role = 'authenticated' then
    if v_auth_uid is null or new.owner_id is distinct from v_auth_uid then
      raise exception using
        errcode = '42501',
        message = 'Stock operation owner does not match authenticated user';
    end if;
  elsif v_jwt_role = 'service_role' then
    null; -- trusted server-side caller; never expose service_role to browsers
  elsif session_user in ('postgres', 'supabase_admin') then
    null; -- local SQL tests / trusted database administration
  else
    raise exception using
      errcode = '42501',
      message = 'Stock operation requires an authenticated or trusted server context';
  end if;

  -- This is deliberately the exact lock key used by the original FSM trigger.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      new.owner_id::text || ':' || new.product_id::text,
      0
    )
  );

  -- Safe retry: if the same operation has already committed, the caller's
  -- ON CONFLICT DO NOTHING can complete without checking its delta twice.
  if exists (
    select 1
    from fsm.stock_operations op
    where op.id = new.id
       or (
         new.client_operation_id is not null
         and op.owner_id = new.owner_id
         and op.client_operation_id = new.client_operation_id
       )
  ) then
    return new;
  end if;

  select coalesce(sum(op.quantity_change), 0)
    into v_current_stock
  from fsm.stock_operations op
  where op.owner_id = new.owner_id
    and op.product_id = new.product_id;

  -- Preserve the existing physical negative-stock guard.
  if v_current_stock + new.quantity_change < 0 then
    raise exception using
      errcode = '23514',
      message = 'Insufficient physical stock for this operation';
  end if;

  -- Only active outstanding units are reserved. Fulfilled and released units
  -- are not subtracted from available inventory.
  select coalesce(
           sum(greatest(r.quantity_reserved::bigint - r.quantity_fulfilled::bigint, 0)),
           0
         )
    into v_active_reserved
  from store_private.stock_reservations r
  where r.owner_id = new.owner_id
    and r.product_id = new.product_id
    and r.reservation_status in ('reserved', 'partially_fulfilled');

  -- A negative movement may use only unreserved stock.
  if new.quantity_change < 0
     and v_current_stock + new.quantity_change < v_active_reserved then
    raise exception using
      errcode = '23514',
      message = 'Insufficient unreserved stock; quantity is reserved for online orders';
  end if;

  return new;
end;
$function$;

alter function fsm.check_stock_balance() owner to postgres;
revoke all on function fsm.check_stock_balance()
  from public, anon, authenticated, service_role;

-- Serialize changes to reservations and prevent total active reservations
-- from exceeding the physical stock ledger.
create or replace function store_private.guard_stock_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_auth_uid uuid := auth.uid();
  v_exclude_id uuid := null;
  v_physical_stock bigint := 0;
  v_other_active_reserved bigint := 0;
  v_new_active_reserved bigint := 0;
begin
  if v_jwt_role = 'authenticated' then
    if v_auth_uid is null or new.owner_id is distinct from v_auth_uid then
      raise exception using
        errcode = '42501',
        message = 'Reservation owner does not match authenticated user';
    end if;
  elsif v_jwt_role = 'service_role' then
    null;
  elsif session_user in ('postgres', 'supabase_admin') then
    null;
  else
    raise exception using
      errcode = '42501',
      message = 'Reservation change requires an authenticated or trusted server context';
  end if;

  if tg_op = 'UPDATE' then
    -- A reservation identity cannot be moved to another tenant, product,
    -- order or order item. Release + a new reservation is the supported path.
    if new.owner_id is distinct from old.owner_id
       or new.product_id is distinct from old.product_id
       or new.order_id is distinct from old.order_id
       or new.order_item_id is distinct from old.order_item_id then
      raise exception using
        errcode = '23514',
        message = 'Reservation identity fields are immutable';
    end if;

    v_exclude_id := old.id;
  end if;

  -- Exactly the same lock as fsm.check_stock_balance().
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      new.owner_id::text || ':' || new.product_id::text,
      0
    )
  );

  select coalesce(sum(op.quantity_change), 0)
    into v_physical_stock
  from fsm.stock_operations op
  where op.owner_id = new.owner_id
    and op.product_id = new.product_id;

  -- On UPDATE exclude the old row and add the proposed NEW version below.
  select coalesce(
           sum(greatest(r.quantity_reserved::bigint - r.quantity_fulfilled::bigint, 0)),
           0
         )
    into v_other_active_reserved
  from store_private.stock_reservations r
  where r.owner_id = new.owner_id
    and r.product_id = new.product_id
    and r.reservation_status in ('reserved', 'partially_fulfilled')
    and (v_exclude_id is null or r.id <> v_exclude_id);

  if new.reservation_status in ('reserved', 'partially_fulfilled') then
    v_new_active_reserved :=
      greatest(new.quantity_reserved::bigint - new.quantity_fulfilled::bigint, 0);
  end if;

  if v_other_active_reserved + v_new_active_reserved > v_physical_stock then
    raise exception using
      errcode = '23514',
      message = 'Reservation exceeds available physical stock';
  end if;

  return new;
end;
$function$;

alter function store_private.guard_stock_reservation() owner to postgres;
revoke all on function store_private.guard_stock_reservation()
  from public, anon, authenticated, service_role;

drop trigger if exists stock_reservation_guard
  on store_private.stock_reservations;

create trigger stock_reservation_guard
before insert or update on store_private.stock_reservations
for each row
execute function store_private.guard_stock_reservation();

commit;

-- POST-APPLY REVIEW (local only):
-- A) Confirm fsm.check_stock_balance() has prosecdef=true and proconfig search_path="".
-- B) Confirm store_private.guard_stock_reservation() has prosecdef=true and empty search_path.
-- C) Confirm no USAGE or table privileges were granted to anon/authenticated/service_role.
-- D) Confirm reservation trigger is enabled.
-- E) Run test_stock_reservation_guard.sql.
-- F) Run the two-session concurrency procedure in
--    docs/FSM_CLIENT_STOCK_RESERVATION_INTEGRATION_DESIGN_2026-12-16.md.
--
-- Note: the fulfilment operation must be implemented as one server-side
-- transaction updating reservation and inserting stock_operations together.
