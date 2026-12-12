-- FSM ADMIN / storefront product labels
-- Adds optional store badges to the existing FSM product catalogue.
-- Safe to apply more than once. No inventory, documents, stock triggers or RLS policies are changed.

begin;

alter table fsm.products
  add column if not exists storefront_bestseller boolean not null default false,
  add column if not exists storefront_new boolean not null default false,
  add column if not exists storefront_promotion boolean not null default false;

comment on column fsm.products.storefront_bestseller is 'Storefront label: bestseller';
comment on column fsm.products.storefront_new is 'Storefront label: new arrival';
comment on column fsm.products.storefront_promotion is 'Storefront label: promotion';

commit;
