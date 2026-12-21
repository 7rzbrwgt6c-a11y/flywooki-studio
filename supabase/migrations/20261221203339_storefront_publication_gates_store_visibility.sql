drop policy if exists products_public_storefront_read on fsm.products;
create policy products_public_storefront_read on fsm.products for select to anon using(
 active and deleted_at is null and item_type=any(array['filament','product','service']::text[])
 and exists(select 1 from fsm.storefront_publications pub where pub.product_id=products.id and pub.is_published)
);
drop policy if exists product_storefront_details_public_read on fsm.product_storefront_details;
create policy product_storefront_details_public_read on fsm.product_storefront_details for select to anon,authenticated using(
 exists(select 1 from fsm.products p join fsm.storefront_publications pub on pub.product_id=p.id where p.id=product_storefront_details.product_id and p.active and p.deleted_at is null and pub.is_published)
);
drop policy if exists product_variants_public_read on fsm.product_variants;
create policy product_variants_public_read on fsm.product_variants for select to anon,authenticated using(
 is_active and exists(select 1 from fsm.products p join fsm.storefront_publications pub on pub.product_id=p.id where p.id=product_variants.product_id and p.active and p.deleted_at is null and pub.is_published)
);
drop policy if exists storefront_availability_public_read on fsm.storefront_availability;
create policy storefront_availability_public_read on fsm.storefront_availability for select to anon using(
 exists(select 1 from fsm.products p join fsm.storefront_publications pub on pub.product_id=p.id where p.id=storefront_availability.product_id and p.active and p.deleted_at is null and pub.is_published)
);
create or replace view public.storefront_products as
select p.id as product_id,p.name,p.manufacturer,p.material,p.color,p.cn_code,p.item_type,p.sale_price,p.unit_weight,pub.featured_rank,
 case when p.item_type='service' then true else coalesce(av.is_available,false) end as available,
 p.catalog_category_id,p.catalog_subcategory_id,p.storefront_bestseller,p.storefront_new,p.storefront_promotion,
 coalesce(d.short_description,'') as short_description,coalesce(d.full_description,'') as full_description,
 coalesce(d.technical_specs,'{}'::jsonb) as technical_specs,coalesce(d.gallery_urls,'{}'::text[]) as gallery_urls,
 coalesce(d.delivery_time,'') as delivery_time,coalesce(v.variants,'[]'::jsonb) as variants,
 coalesce(d.shipping_required,true) as shipping_required,coalesce(d.related_product_ids,'{}'::uuid[]) as related_product_ids,
 coalesce(d.tile_image_path,'') as tile_image_path
from fsm.products p
left join fsm.storefront_publications pub on pub.product_id=p.id
left join fsm.storefront_availability av on av.product_id=p.id
left join fsm.product_storefront_details d on d.product_id=p.id
left join lateral(select jsonb_agg(jsonb_build_object('id',pv.id,'sku',pv.sku,'name',pv.name,'option_values',pv.option_values,'price_override',pv.price_override,'stock_quantity',pv.stock_quantity,'image_url',pv.image_url,'sort_order',pv.sort_order) order by pv.sort_order,pv.name) as variants from fsm.product_variants pv where pv.product_id=p.id and pv.is_active) v on true
where p.active and p.deleted_at is null and p.item_type=any(array['filament','product','service']::text[]) and coalesce(pub.is_published,false);
