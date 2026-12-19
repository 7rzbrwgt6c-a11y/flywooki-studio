-- Allow FSM ADMIN to publish active filament and service entries to FSM CLIENT.
-- Services are always available and do not use physical stock.
begin;

drop policy products_public_storefront_read on fsm.products;
create policy products_public_storefront_read
  on fsm.products
  for select to anon
  using (
    active
    and item_type in ('filament', 'service')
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
  pub.featured_rank,
  case
    when p.item_type = 'service' then true
    else coalesce(av.is_available, false)
  end as available
from fsm.storefront_publications pub
join fsm.products p on p.id = pub.product_id
left join fsm.storefront_availability av on av.product_id = p.id
where pub.is_published
  and p.active
  and p.item_type in ('filament', 'service');

comment on view public.storefront_products is
  'Public FSM CLIENT catalog: only explicitly published, active filaments and services, approved fields and a boolean availability signal.';

commit;
