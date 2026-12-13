-- FSM ADMIN / hierarchical catalogue categories
-- Creates category trees for filaments, products and services, and optional product references.
begin;

create table if not exists fsm.catalog_categories (
  id text primary key,
  scope text not null check (scope in ('filament','product','service')),
  name text not null check (length(btrim(name)) > 0),
  parent_id text references fsm.catalog_categories(id) on delete restrict,
  sort_order integer not null default 0,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create unique index if not exists catalog_categories_scope_parent_name_uq
  on fsm.catalog_categories (scope, coalesce(parent_id, ''), lower(name));
create index if not exists catalog_categories_scope_order_idx
  on fsm.catalog_categories (scope, sort_order, name);

grant usage on schema fsm to authenticated;
grant select, insert, update, delete on fsm.catalog_categories to authenticated;
alter table fsm.catalog_categories enable row level security;

drop policy if exists catalog_categories_admin_read on fsm.catalog_categories;
create policy catalog_categories_admin_read
  on fsm.catalog_categories
  for select to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com');

drop policy if exists catalog_categories_admin_write on fsm.catalog_categories;
create policy catalog_categories_admin_write
  on fsm.catalog_categories
  for all to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com');

alter table fsm.products
  add column if not exists catalog_category_id text,
  add column if not exists catalog_subcategory_id text;

comment on table fsm.catalog_categories is 'Hierarchical categories for FSM filaments, products and services.';
comment on column fsm.products.catalog_category_id is 'Selected top-level catalogue category (text key from fsm.catalog_categories).';
comment on column fsm.products.catalog_subcategory_id is 'Optional selected child category (text key from fsm.catalog_categories).';

insert into fsm.catalog_categories (id,scope,name,parent_id,sort_order,enabled) values
 ('filament-pla','filament','PLA',null,10,true),
 ('filament-pla-silk','filament','PLA SILK','filament-pla',11,true),
 ('filament-pla-plus','filament','PLA+',null,20,true),
 ('filament-petg','filament','PETG',null,30,true),
 ('filament-abs','filament','ABS',null,40,true),
 ('filament-asa','filament','ASA',null,50,true),
 ('filament-tpu','filament','TPU',null,60,true),
 ('filament-nylon-pa','filament','Nylon (PA)',null,70,true),
 ('filament-pc','filament','PC',null,80,true),
 ('filament-pa','filament','PA',null,90,true),
 ('filament-pla-cf','filament','PLA CF',null,100,true),
 ('filament-petg-cf','filament','PETG CF',null,110,true),
 ('filament-pa-cf','filament','PA CF',null,120,true),
 ('filament-asa-cf','filament','ASA CF',null,130,true),
 ('filament-inny','filament','Inny',null,140,true),
 ('product-ready-prints','product','Gotowe wydruki',null,10,true),
 ('product-keychains','product','Breloki','product-ready-prints',11,true),
 ('product-figurines','product','Figurki','product-ready-prints',12,true),
 ('product-accessories','product','Części i akcesoria',null,20,true),
 ('service-3d-print','service','Usługi druku 3D',null,10,true),
 ('service-custom-print','service','Druk na zamówienie','service-3d-print',11,true),
 ('service-3d-design','service','Projektowanie 3D','service-3d-print',12,true)
on conflict (id) do nothing;

update fsm.products p
set catalog_category_id = c.parent_id, catalog_subcategory_id = c.id
from fsm.catalog_categories c
where c.scope = coalesce(p.item_type,'filament')
  and c.parent_id is not null
  and lower(btrim(coalesce(p.material,''))) = lower(c.name)
  and p.catalog_category_id is null;

update fsm.products p
set catalog_category_id = c.id
from fsm.catalog_categories c
where c.scope = coalesce(p.item_type,'filament')
  and c.parent_id is null
  and lower(btrim(coalesce(p.material,''))) = lower(c.name)
  and p.catalog_category_id is null;

commit;
