-- Storefront product descriptions, technical data, gallery links and selectable variants.
create table if not exists fsm.product_storefront_details (
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references fsm.products(id) on delete cascade,
  short_description text not null default '',
  full_description text not null default '',
  technical_specs jsonb not null default '{}'::jsonb,
  gallery_urls text[] not null default '{}',
  delivery_time text not null default '',
  updated_at timestamptz not null default now(),
  primary key (product_id)
);
create table if not exists fsm.product_variants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references fsm.products(id) on delete cascade,
  sku text,
  name text not null,
  option_values jsonb not null default '{}'::jsonb,
  price_override numeric(12,2),
  stock_quantity numeric(12,3),
  image_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variants_price_nonnegative check (price_override is null or price_override >= 0),
  constraint product_variants_stock_nonnegative check (stock_quantity is null or stock_quantity >= 0)
);
create index if not exists product_variants_product_sort_idx on fsm.product_variants(product_id, sort_order, name);
alter table fsm.product_storefront_details enable row level security;
alter table fsm.product_variants enable row level security;
drop policy if exists product_storefront_details_owner_all on fsm.product_storefront_details;
create policy product_storefront_details_owner_all on fsm.product_storefront_details for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists product_storefront_details_public_read on fsm.product_storefront_details;
create policy product_storefront_details_public_read on fsm.product_storefront_details for select to anon, authenticated using (exists(select 1 from fsm.products p join fsm.storefront_publications pub on pub.product_id=p.id where p.id=product_storefront_details.product_id and p.active and p.deleted_at is null and pub.is_published));
drop policy if exists product_variants_owner_all on fsm.product_variants;
create policy product_variants_owner_all on fsm.product_variants for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists product_variants_public_read on fsm.product_variants;
create policy product_variants_public_read on fsm.product_variants for select to anon, authenticated using (is_active and exists(select 1 from fsm.products p join fsm.storefront_publications pub on pub.product_id=p.id where p.id=product_variants.product_id and p.active and p.deleted_at is null and pub.is_published));
grant select on fsm.product_storefront_details, fsm.product_variants to anon, authenticated;
grant insert, update, delete on fsm.product_storefront_details, fsm.product_variants to authenticated;
create or replace view public.storefront_products as
select p.id as product_id,p.name,p.manufacturer,p.material,p.color,p.cn_code,p.item_type,p.sale_price,p.unit_weight,pub.featured_rank,
case when p.item_type='service' then true else coalesce(av.is_available,false) end as available,
p.catalog_category_id,p.catalog_subcategory_id,p.storefront_bestseller,p.storefront_new,p.storefront_promotion,
coalesce(d.short_description,'') as short_description,coalesce(d.full_description,'') as full_description,
coalesce(d.technical_specs,'{}'::jsonb) as technical_specs,coalesce(d.gallery_urls,'{}'::text[]) as gallery_urls,
coalesce(d.delivery_time,'') as delivery_time,coalesce(v.variants,'[]'::jsonb) as variants
from fsm.storefront_publications pub join fsm.products p on p.id=pub.product_id
left join fsm.storefront_availability av on av.product_id=p.id
left join fsm.product_storefront_details d on d.product_id=p.id
left join lateral (select jsonb_agg(jsonb_build_object('id',pv.id,'sku',pv.sku,'name',pv.name,'option_values',pv.option_values,'price_override',pv.price_override,'stock_quantity',pv.stock_quantity,'image_url',pv.image_url,'sort_order',pv.sort_order) order by pv.sort_order,pv.name) as variants from fsm.product_variants pv where pv.product_id=p.id and pv.is_active) v on true
where pub.is_published and p.active and p.deleted_at is null and p.item_type=any(array['filament','product','service']::text[]);
grant select on public.storefront_products to anon, authenticated;
