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

-- The invoker view respects the narrowly scoped anonymous grants and RLS policies below.
create policy storefront_publications_public_read
  on fsm.storefront_publications
  for select to anon
  using (is_published);

create policy products_public_storefront_read
  on fsm.products
  for select to anon
  using (
    active
    and exists (
      select 1
      from fsm.storefront_publications pub
      where pub.product_id = products.id
        and pub.is_published
    )
  );

grant usage on schema fsm to anon;
grant select (product_id, is_published, featured_rank)
  on fsm.storefront_publications to anon;
grant select (id, name, manufacturer, material, color, cn_code, item_type, sale_price, unit_weight, active)
  on fsm.products to anon;

create view public.storefront_products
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
  pub.featured_rank
from fsm.storefront_publications pub
join fsm.products p on p.id = pub.product_id
where pub.is_published and p.active;

grant select on public.storefront_products to anon, authenticated;
comment on view public.storefront_products is
  'Public FSM CLIENT catalog: only explicitly published, active products and approved fields.';

commit;
