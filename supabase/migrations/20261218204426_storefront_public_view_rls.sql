-- Replace the initial catalog view with a SECURITY INVOKER view and
-- narrow anonymous column grants. Public rows remain explicitly published only.
begin;

drop view public.storefront_products;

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
      select 1 from fsm.storefront_publications pub
      where pub.product_id = products.id and pub.is_published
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
select p.id as product_id, p.name, p.manufacturer, p.material, p.color,
       p.cn_code, p.item_type, p.sale_price, p.unit_weight, pub.featured_rank
from fsm.storefront_publications pub
join fsm.products p on p.id = pub.product_id
where pub.is_published and p.active;

grant select on public.storefront_products to anon, authenticated;
comment on view public.storefront_products is
  'Public FSM CLIENT catalog: only explicitly published, active products and approved fields.';

commit;
