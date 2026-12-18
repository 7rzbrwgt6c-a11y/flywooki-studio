-- FSM CLIENT / shared physical-stock + reservation guard
-- Date: 2026-12-18
--
-- STATUS: DRAFT / LOCAL-ONLY / NOT FOR PRODUCTION.
-- Preconditions:
--   1) Restore fsm_schema_2026-12-16.sql into a disposable local Supabase DB.
--   2) Apply 20261207100000_store_private_stage1a.sql locally.
--   3) Apply 20261215_stage1a_review_patch.sql locally.
--   4) Apply 20261216_stage1a_relational_integrity_patch.sql locally.
--
-- Goal:
--   * Keep the existing advisory-lock key exactly the same:
--       hashtextextended(owner_id || ':' || product_id, 0)
--   * Make FSM stock issues respect all active store reservations.
--   * Make reservation inserts/increases respect the physical balance.
--   * Prevent deleting or moving reservation identity fields.
--
-- This patch deliberately does NOT add client-facing RPCs or provider APIs.
-- store_private remains unexposed and direct access stays revoked. Future
-- order/fulfilment RPCs must update reservations and insert stock_operations
-- inside ONE database transaction. A fulfilled quantity must never be reduced
-- from reservations in a different transaction from the corresponding issue.
--
-- Active reservation definition for this guard:
--   reservation_status IN ('reserved','partially_fulfilled')
--   remaining = quantity_reserved - quantity_fulfilled
--
-- Release of a failed/cancelled/expired order must explicitly update the
-- reservation_status to 'released' through a trusted server-side function.
-- This guard is intentionally fail-closed: a stale active reservation can
-- temporarily reduce available stock, but cannot permit overselling.

begin;

-- Replace the physical-only guard with a shared guard. This trigger function
-- needs narrowly-scoped elevated read access to store_private. Its owner is
-- postgres (the existing owner), search_path is empty, every object is
-- schema-qualified, and no client role receives EXECUTE.
create or replace function fsm.check_stock_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_auth_uid uuid := auth.uid();
  v_existing_operation fsm.stock_operations%rowtype;
  current_stock bigint;
  active_reserved bigint;
begin
  -- SECURITY DEFINER bypasses ordinary RLS checks, so enforce the tenant
  -- boundary explicitly for browser-authenticated ADMIN requests.
  if v_jwt_role = 'authenticated' then
    if v_auth_uid is null or new.owner_id is distinct from v_auth_uid then
      raise exception using
        errcode = '42501',
        message = 'Stock operation owner does not match authenticated user';
    end if;
  elsif v_jwt_role = 'service_role' then
    null; -- trusted server-side context; never expose its key in the browser
  elsif session_user in ('postgres', 'supabase_admin') then
    null; -- trusted SQL administration and local test sessions
  else
    raise exception using
      errcode = '42501',
      message = 'Stock operation requires an authenticated or trusted server context';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      new.owner_id::text || ':' || new.product_id::text,
      0
    )
  );

  -- Sequential retry protection. If this exact operation has already committed,
  -- skip the duplicate BEFORE the stock balance is evaluated a second time.
  select so.*
    into v_existing_operation
  from fsm.stock_operations as so
  where so.id = new.id
     or (
       new.client_operation_id is not null
       and so.owner_id = new.owner_id
       and so.client_operation_id = new.client_operation_id
     )
  order by (so.id = new.id) desc
  limit 1;

  if found then
    if v_existing_operation.owner_id is distinct from new.owner_id
       or v_existing_operation.product_id is distinct from new.product_id
       or v_existing_operation.operation_type is distinct from new.operation_type
       or v_existing_operation.quantity_change is distinct from new.quantity_change
       or v_existing_operation.reference_id is distinct from new.reference_id
       or v_existing_operation.client_operation_id is distinct from new.client_operation_id then
      raise exception using
        errcode = '23505',
        message = 'Stock operation idempotency key was reused with a different payload';
    end if;
    return null;
  end if;

  select coalesce(pg_catalog.sum(so.quantity_change), 0)
    into current_stock
  from fsm.stock_operations as so
  where so.owner_id = new.owner_id
    and so.product_id = new.product_id;

  select coalesce(
    pg_catalog.sum(sr.quantity_reserved - sr.quantity_fulfilled),
    0
  )
    into active_reserved
  from store_private.stock_reservations as sr
  where sr.owner_id = new.owner_id
    and sr.product_id = new.product_id
    and sr.reservation_status in ('reserved', 'partially_fulfilled')
    and (sr.quantity_reserved - sr.quantity_fulfilled) > 0;

  if new.quantity_change < 0
     and current_stock + new.quantity_change < active_reserved then
    raise exception
      'Stock issue would consume quantity reserved by online orders (owner %, product %, physical after issue %, reserved %)',
      new.owner_id,
      new.product_id,
      current_stock + new.quantity_change,
      active_reserved
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

alter function fsm.check_stock_balance() owner to postgres;
revoke all on function fsm.check_stock_balance()
  from public, anon, authenticated, service_role;

-- Serialize changes to reservations on the same owner + product key and
-- reject reservation growth above the physical stock balance.
create or replace function store_private.guard_stock_reservation_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_auth_uid uuid := auth.uid();
  current_stock bigint;
  other_active_reserved bigint;
  old_active_remaining bigint := 0;
  new_active_remaining bigint := 0;
begin
  if tg_op = 'DELETE' then
    raise exception
      'Stock reservations are retained as audit records; release them by changing reservation_status'
      using errcode = '55000';
  end if;

  -- SECURITY DEFINER bypasses RLS; preserve explicit tenant validation.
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
    if new.owner_id is distinct from old.owner_id
       or new.product_id is distinct from old.product_id
       or new.order_id is distinct from old.order_id
       or new.order_item_id is distinct from old.order_item_id then
      raise exception
        'Reservation owner, product, order and order item identity are immutable'
        using errcode = '23514';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        old.owner_id::text || ':' || old.product_id::text,
        0
      )
    );

    if old.reservation_status in ('reserved', 'partially_fulfilled') then
      old_active_remaining := old.quantity_reserved - old.quantity_fulfilled;
    end if;

    select coalesce(
      pg_catalog.sum(sr.quantity_reserved - sr.quantity_fulfilled),
      0
    )
      into other_active_reserved
    from store_private.stock_reservations as sr
    where sr.owner_id = old.owner_id
      and sr.product_id = old.product_id
      and sr.id <> old.id
      and sr.reservation_status in ('reserved', 'partially_fulfilled')
      and (sr.quantity_reserved - sr.quantity_fulfilled) > 0;
  else
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        new.owner_id::text || ':' || new.product_id::text,
        0
      )
    );

    select coalesce(
      pg_catalog.sum(sr.quantity_reserved - sr.quantity_fulfilled),
      0
    )
      into other_active_reserved
    from store_private.stock_reservations as sr
    where sr.owner_id = new.owner_id
      and sr.product_id = new.product_id
      and sr.reservation_status in ('reserved', 'partially_fulfilled')
      and (sr.quantity_reserved - sr.quantity_fulfilled) > 0;
  end if;

  if new.reservation_status in ('reserved', 'partially_fulfilled') then
    new_active_remaining := new.quantity_reserved - new.quantity_fulfilled;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := pg_catalog.now();
  end if;

  select coalesce(pg_catalog.sum(so.quantity_change), 0)
    into current_stock
  from fsm.stock_operations as so
  where so.owner_id = new.owner_id
    and so.product_id = new.product_id;

  -- Releasing or fulfilling an existing reservation is allowed even if the
  -- current database already has a legacy stock discrepancy. Increasing the
  -- reserved amount is allowed only when the resulting total is covered.
  if other_active_reserved + new_active_remaining > current_stock
     and new_active_remaining > old_active_remaining then
    raise exception
      'Reservation exceeds available physical stock (owner %, product %, physical %, other reserved %, requested remaining %)',
      new.owner_id,
      new.product_id,
      current_stock,
      other_active_reserved,
      new_active_remaining
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

alter function store_private.guard_stock_reservation_balance() owner to postgres;
revoke all on function store_private.guard_stock_reservation_balance()
  from public, anon, authenticated, service_role;

drop trigger if exists stock_reservations_balance_guard
  on store_private.stock_reservations;

create trigger stock_reservations_balance_guard
before insert or update or delete
on store_private.stock_reservations
for each row
execute function store_private.guard_stock_reservation_balance();

commit;

-- POST-APPLY VERIFICATION (LOCAL ONLY):
-- 1) fsm.check_stock_balance() must be SECURITY DEFINER, owner postgres,
--    search_path = ''.
-- 2) store_private.guard_stock_reservation_balance() must be SECURITY DEFINER,
--    owner postgres, search_path = ''.
-- 3) stock_reservations_balance_guard must exist and be enabled.
-- 4) Neither trigger function may be executable by PUBLIC/anon/authenticated/
--    service_role directly.
-- 5) Run test_stock_reservation_guard.sql.
--
-- NOT COVERED YET:
-- * Public/exposed API or Edge Function for order creation/reserve/fulfil/release.
-- * End-to-end Tpay verification and payment state transitions.
-- * Expiration worker for unpaid reservations.
-- * Two-session concurrency test; required before considering this safe.
-- * Reconciliation/repair for any pre-existing stock below reserved quantity.
