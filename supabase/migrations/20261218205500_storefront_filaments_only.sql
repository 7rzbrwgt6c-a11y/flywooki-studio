-- Restrict the public catalog to filaments selected by FSM ADMIN.
begin;

drop policy products_public_storefront_read on fsm.products;
create policy products_public_storefront_read
  on fsm.products
  for select to anon
  using (
    active
    and item_type = 'filament'
    and exists (
      select 1
      from fsm.storefront_publications pub
      where pub.product_id = products.id
        and pub.is_published
    )
  );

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
  pub.featured_rank
from fsm.storefront_publications pub
join fsm.products p on p.id = pub.product_id
where pub.is_published and p.active and p.item_type = 'filament';

comment on view public.storefront_products is
  'Public FSM CLIENT catalog: only explicitly published, active filament products and approved fields.';

commit;
