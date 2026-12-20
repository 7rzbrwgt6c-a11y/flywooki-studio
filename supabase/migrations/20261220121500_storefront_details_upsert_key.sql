-- Give product details a stable id for the FSM PostgREST upsert client.
alter table fsm.product_storefront_details add column if not exists id uuid default gen_random_uuid();
update fsm.product_storefront_details set id=gen_random_uuid() where id is null;
alter table fsm.product_storefront_details alter column id set not null;
alter table fsm.product_storefront_details drop constraint if exists product_storefront_details_pkey;
alter table fsm.product_storefront_details add constraint product_storefront_details_pkey primary key (id);
create unique index if not exists product_storefront_details_product_id_uidx on fsm.product_storefront_details(product_id);
