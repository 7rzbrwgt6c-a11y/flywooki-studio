-- FSM CLIENT: safe live catalog bridge from FSM ADMIN to the public storefront.
-- Only explicitly published products appear in the public view.
begin;

create table fsm.storefront_publications (
  owner_id uuid not null,
  product_id uuid not null,
  is_published boolean not null default false,
  featured_rank integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint storefront_publications_pkey primary key (owner_id, product_id),
  constraint storefront_publications_product_fk
    foreign key (owner_id, product_id)
    references fsm.products (owner_id, id)
    on delete cascade,
  constraint storefront_publications_featured_rank_check
    check (featured_rank >= 0)
);

alter table fsm.storefront_publications enable row level security;

create policy storefront_publications_owner_all
  on fsm.storefront_publications
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

grant usage on schema fsm to authenticated;
grant select, insert, update, delete
  on fsm.storefront_publications to authenticated;

-- This deliberately owner-executed, security-barrier view exposes only safe,
-- published product fields. It omits cost, margin, notes, supplier data and raw stock.
create view public.storefront_products
with (security_barrier = true, security_invoker = false)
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
  (p.item_type = 'service' or coalesce(sb.stock_quantity, 0) > 0) as available,
  pub.featured_rank
from fsm.storefront_publications pub
join fsm.products p
  on p.owner_id = pub.owner_id and p.id = pub.product_id
left join lateral (
  select coalesce(sum(op.quantity_change), 0) as stock_quantity
  from fsm.stock_operations op
  where op.owner_id = p.owner_id and op.product_id = p.id
) sb on true
where pub.is_published and p.active;

grant select on public.storefront_products to anon, authenticated;
comment on view public.storefront_products is
  'Public FSM CLIENT catalog: only explicitly published, active products and approved fields.';

commit;
