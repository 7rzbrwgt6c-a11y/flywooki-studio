-- FSM CLIENT: safe availability signal and idempotent physical stocktake.
-- The public catalog receives only a boolean; exact inventory remains in FSM ADMIN.
begin;

create schema if not exists store_private;
revoke all on schema store_private from public, anon, authenticated, service_role;

create table fsm.storefront_availability (
  product_id uuid primary key references fsm.products(id) on delete cascade,
  is_available boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table fsm.storefront_availability enable row level security;

create policy storefront_availability_public_read
  on fsm.storefront_availability
  for select to anon
  using (
    exists (
      select 1
      from fsm.storefront_publications pub
      where pub.product_id = storefront_availability.product_id
        and pub.is_published
    )
  );
grant select (product_id, is_available)
  on fsm.storefront_availability to anon;

create or replace function store_private.refresh_storefront_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_id uuid;
  v_product_id uuid;
  v_available boolean;
begin
  v_owner_id := new.owner_id;
  v_product_id := new.product_id;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner_id::text || ':' || v_product_id::text, 0)
  );

  select coalesce(sum(op.quantity_change), 0) > 0
    into v_available
  from fsm.stock_operations op
  where op.owner_id = v_owner_id and op.product_id = v_product_id;

  insert into fsm.storefront_availability(product_id, is_available, updated_at)
  values (v_product_id, v_available, pg_catalog.now())
  on conflict (product_id) do update
    set is_available = excluded.is_available,
        updated_at = pg_catalog.now();

  return new;
end;
$function$;
revoke all on function store_private.refresh_storefront_availability()
  from public, anon, authenticated, service_role;

create trigger storefront_availability_stock_operation
  after insert on fsm.stock_operations
  for each row execute function store_private.refresh_storefront_availability();

create trigger storefront_availability_publication
  after insert or update on fsm.storefront_publications
  for each row execute function store_private.refresh_storefront_availability();

-- Populate the boolean projection if publications existed before this migration.
insert into fsm.storefront_availability(product_id, is_available, updated_at)
select pub.product_id,
       coalesce(sum(op.quantity_change), 0) > 0,
       pg_catalog.now()
from fsm.storefront_publications pub
left join fsm.stock_operations op
  on op.owner_id = pub.owner_id and op.product_id = pub.product_id
group by pub.product_id
on conflict (product_id) do update
  set is_available = excluded.is_available,
      updated_at = pg_catalog.now();

create or replace function fsm.apply_stocktake(
  p_product_id uuid,
  p_counted_quantity bigint,
  p_operation_id uuid
)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_owner_id uuid;
  v_current_quantity bigint;
  v_delta bigint;
  v_existing_product_id uuid;
  v_existing_quantity bigint;
  v_existing_notes text;
  v_note text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_counted_quantity is null or p_counted_quantity < 0 then
    raise exception 'Counted quantity must be a non-negative integer' using errcode = '22023';
  end if;
  if p_operation_id is null then
    raise exception 'Operation id is required' using errcode = '22023';
  end if;

  select p.owner_id into v_owner_id
  from fsm.products p
  where p.id = p_product_id;

  if v_owner_id is null or v_owner_id <> auth.uid() then
    raise exception 'Product is outside the authenticated owner scope' using errcode = '42501';
  end if;

  if exists (
    select 1 from fsm.products p
    where p.id = p_product_id and p.item_type = 'service'
  ) then
    raise exception 'Services do not have physical stock' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner_id::text || ':' || p_product_id::text, 0)
  );

  v_note := 'FSM · spis z natury · stan=' || p_counted_quantity::text;

  select op.product_id, op.quantity_change, op.notes
    into v_existing_product_id, v_existing_quantity, v_existing_notes
  from fsm.stock_operations op
  where op.owner_id = v_owner_id and op.client_operation_id = p_operation_id;

  if found then
    if v_existing_product_id <> p_product_id or v_existing_notes <> v_note then
      raise exception 'Operation id was already used for a different stocktake' using errcode = '23505';
    end if;
    select coalesce(sum(op.quantity_change), 0)
      into v_current_quantity
    from fsm.stock_operations op
    where op.owner_id = v_owner_id and op.product_id = p_product_id;
    return pg_catalog.jsonb_build_object(
      'current_quantity', v_current_quantity,
      'counted_quantity', p_counted_quantity,
      'quantity_change', v_existing_quantity,
      'operation_id', p_operation_id,
      'already_applied', true
    );
  end if;

  select coalesce(sum(op.quantity_change), 0)
    into v_current_quantity
  from fsm.stock_operations op
  where op.owner_id = v_owner_id and op.product_id = p_product_id;

  v_delta := p_counted_quantity - v_current_quantity;

  if v_delta = 0 then
    return pg_catalog.jsonb_build_object(
      'current_quantity', v_current_quantity,
      'counted_quantity', p_counted_quantity,
      'quantity_change', 0,
      'operation_id', null,
      'already_applied', false
    );
  end if;

  insert into fsm.stock_operations (
    id, owner_id, product_id, operation_type, quantity_change,
    notes, client_operation_id
  ) values (
    p_operation_id, v_owner_id, p_product_id, 'correction', v_delta,
    v_note, p_operation_id
  );

  return pg_catalog.jsonb_build_object(
    'current_quantity', p_counted_quantity,
    'counted_quantity', p_counted_quantity,
    'quantity_change', v_delta,
    'operation_id', p_operation_id,
    'already_applied', false
  );
end;
$function$;
revoke all on function fsm.apply_stocktake(uuid, bigint, uuid)
  from public, anon, service_role;
grant execute on function fsm.apply_stocktake(uuid, bigint, uuid)
  to authenticated;

create or replace view public.storefront_products
with (security_barrier = true, security_invoker = true)
as
select
  p.id as product_id,
  p.name,
  p.manufacturer,
  p.material,
  p.color,
  p.cn_code,
  p.item_type,
  p.sale_price,
  p.unit_weight,
  pub.featured_rank,
  coalesce(av.is_available, false) as available
from fsm.storefront_publications pub
join fsm.products p on p.id = pub.product_id
left join fsm.storefront_availability av on av.product_id = p.id
where pub.is_published and p.active and p.item_type = 'filament';

comment on view public.storefront_products is
  'Public FSM CLIENT catalog: only explicitly published, active filament products, approved fields and a boolean availability signal.';

commit;
