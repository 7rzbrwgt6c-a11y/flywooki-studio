alter table fsm.catalog_categories add column if not exists image_path text;
alter table fsm.product_storefront_details add column if not exists shipping_required boolean not null default true;
alter table fsm.product_storefront_details add column if not exists related_product_ids uuid[] not null default '{}';
alter table fsm.product_storefront_details add column if not exists tile_image_path text;
alter table fsm.suppliers add column if not exists active boolean not null default true;

create table if not exists fsm.storefront_downloads(
 owner_id uuid not null,
 product_id uuid not null references fsm.products(id) on delete cascade,
 storage_path text not null,
 file_name text not null,
 mime_type text,
 updated_at timestamptz not null default now(),
 primary key(owner_id,product_id)
);
create table if not exists fsm.storefront_orders(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 order_number text not null unique,
 customer_name text not null,
 customer_email text not null,
 customer_phone text not null default '',
 delivery_method text not null default 'shipping' check(delivery_method in ('shipping','pickup','contact')),
 shipping_address jsonb not null default '{}'::jsonb,
 customer_note text not null default '',
 subtotal numeric(12,2) not null default 0 check(subtotal>=0),
 shipping_cost numeric(12,2) not null default 0 check(shipping_cost>=0),
 total numeric(12,2) not null default 0 check(total>=0),
 payment_status text not null default 'pending' check(payment_status in ('pending','paid','failed','refunded')),
 fulfillment_status text not null default 'new' check(fulfillment_status in ('new','processing','ready','shipped','completed','cancelled')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists storefront_orders_owner_created_idx on fsm.storefront_orders(owner_id,created_at desc);
create table if not exists fsm.storefront_order_items(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 order_id uuid not null references fsm.storefront_orders(id) on delete cascade,
 product_id uuid references fsm.products(id) on delete set null,
 sku text not null default '',
 product_name text not null,
 quantity integer not null check(quantity between 1 and 99),
 unit_price numeric(12,2) not null check(unit_price>=0),
 line_total numeric(12,2) not null check(line_total>=0),
 item_snapshot jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists storefront_order_items_owner_order_idx on fsm.storefront_order_items(owner_id,order_id);

alter table fsm.storefront_downloads enable row level security;
alter table fsm.storefront_orders enable row level security;
alter table fsm.storefront_order_items enable row level security;
drop policy if exists storefront_downloads_owner_all on fsm.storefront_downloads;
create policy storefront_downloads_owner_all on fsm.storefront_downloads for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
drop policy if exists storefront_orders_owner_select on fsm.storefront_orders;
create policy storefront_orders_owner_select on fsm.storefront_orders for select to authenticated using(owner_id=auth.uid());
drop policy if exists storefront_orders_owner_update on fsm.storefront_orders;
create policy storefront_orders_owner_update on fsm.storefront_orders for update to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
drop policy if exists storefront_order_items_owner_select on fsm.storefront_order_items;
create policy storefront_order_items_owner_select on fsm.storefront_order_items for select to authenticated using(owner_id=auth.uid());
grant select,update on fsm.storefront_orders to authenticated;
grant select on fsm.storefront_order_items to authenticated;
grant select,insert,update,delete on fsm.storefront_downloads to authenticated;

