-- FSM CLIENT / Stage 1A
-- Draft migration only. NOT EXECUTED against any Supabase project.
--
-- Preconditions to verify before applying:
-- 1) fsm.products has id UUID and owner_id UUID NOT NULL.
-- 2) fsm.products.id is its primary key and there are no schema changes since audit.
-- 3) Supabase roles anon, authenticated and service_role exist.
-- 4) The migration is first tested on a disposable/staging database.
--
-- This migration creates private store metadata/order tables only.
-- It does NOT alter stock triggers, stock_operations, sales_documents,
-- sales_items, existing RLS policies, FSM ADMIN code, or provider integrations.
--
-- SECURITY MODEL:
-- - store_private is not intended to be an exposed PostgREST schema.
-- - No direct table privileges are granted to client roles or service_role.
-- - RLS is enabled and forced with no client policies (default deny).
-- - Future server-side RPCs must be SECURITY DEFINER, owned by a trusted role,
--   use an empty search_path, fully qualify every object, and receive narrowly
--   scoped EXECUTE grants only after review.

begin;

create schema if not exists store_private;

revoke all on schema store_private from public, anon, authenticated, service_role;

-- A composite unique key is needed for tenant-safe foreign keys.
-- id is already globally unique; this index does not change product identity.
-- Reuse the preflight-approved index name; IF NOT EXISTS avoids a duplicate
-- when the index was already created during the read-only verification workflow.
create unique index if not exists products_owner_id_id_uidx
  on fsm.products (owner_id, id);

create table if not exists store_private.product_publication (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  slug text not null,
  title text not null,
  short_description text,
  description text,
  seo_title text,
  seo_description text,
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_publication_slug_not_blank check (length(btrim(slug)) > 0),
  constraint product_publication_title_not_blank check (length(btrim(title)) > 0),
  constraint product_publication_owner_id_id_uq unique (owner_id, id),
  constraint product_publication_owner_slug_uq unique (owner_id, slug)
);

create table if not exists store_private.product_variants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  publication_id uuid not null,
  product_id uuid not null,
  variant_label text,
  attributes jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint product_variants_attributes_object check (jsonb_typeof(attributes) = 'object'),
  constraint product_variants_owner_id_id_uq unique (owner_id, id),
  constraint product_variants_publication_product_uq unique (owner_id, publication_id, product_id),
  constraint product_variants_publication_fk
    foreign key (owner_id, publication_id)
    references store_private.product_publication (owner_id, id)
    on delete cascade,
  constraint product_variants_fsm_product_fk
    foreign key (owner_id, product_id)
    references fsm.products (owner_id, id)
    on delete restrict
);

create table if not exists store_private.product_gallery (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  publication_id uuid not null,
  storage_path text not null,
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint product_gallery_storage_path_not_blank check (length(btrim(storage_path)) > 0),
  constraint product_gallery_publication_fk
    foreign key (owner_id, publication_id)
    references store_private.product_publication (owner_id, id)
    on delete cascade
);

create unique index if not exists product_gallery_one_primary_uq
  on store_private.product_gallery (owner_id, publication_id)
  where is_primary;

create index if not exists product_variants_product_idx
  on store_private.product_variants (owner_id, product_id);

create index if not exists product_gallery_publication_sort_idx
  on store_private.product_gallery (owner_id, publication_id, sort_order, created_at);

create table if not exists store_private.orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_number text not null,
  idempotency_key text not null,
  customer_user_id uuid,
  customer_email text not null,
  customer_phone text,
  customer_name text not null,
  customer_snapshot jsonb not null default '{}'::jsonb,
  billing_snapshot jsonb not null default '{}'::jsonb,
  delivery_method text not null,
  delivery_snapshot jsonb not null default '{}'::jsonb,
  currency char(3) not null default 'PLN',
  items_net numeric(14,2) not null default 0,
  items_tax numeric(14,2) not null default 0,
  items_gross numeric(14,2) not null default 0,
  delivery_gross numeric(14,2) not null default 0,
  discount_gross numeric(14,2) not null default 0,
  total_gross numeric(14,2) not null default 0,
  order_status text not null default 'awaiting_payment',
  payment_status text not null default 'pending',
  fulfillment_status text not null default 'not_started',
  customer_note text,
  internal_note text,
  expires_at timestamptz,
  paid_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_owner_id_id_uq unique (owner_id, id),
  constraint orders_owner_number_uq unique (owner_id, order_number),
  constraint orders_owner_idempotency_uq unique (owner_id, idempotency_key),
  constraint orders_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint orders_delivery_method_check
    check (delivery_method in ('courier', 'pickup_point', 'personal_pickup')),
  constraint orders_order_status_check
    check (order_status in (
      'new', 'awaiting_payment', 'confirmed', 'processing',
      'on_hold', 'stock_conflict', 'completed', 'cancelled'
    )),
  constraint orders_payment_status_check
    check (payment_status in (
      'pending', 'paid', 'failed', 'partially_refunded', 'refunded', 'disputed'
    )),
  constraint orders_fulfillment_status_check
    check (fulfillment_status in (
      'not_started', 'picking', 'ready_to_ship', 'released', 'shipped', 'delivered'
    )),
  constraint orders_amounts_nonnegative check (
    items_net >= 0 and items_tax >= 0 and items_gross >= 0
    and delivery_gross >= 0 and discount_gross >= 0 and total_gross >= 0
  ),
  constraint orders_totals_consistent check (
    items_gross = items_net + items_tax
    and discount_gross <= items_gross + delivery_gross
    and total_gross = items_gross + delivery_gross - discount_gross
  ),
  constraint orders_customer_snapshot_object check (jsonb_typeof(customer_snapshot) = 'object'),
  constraint orders_billing_snapshot_object check (jsonb_typeof(billing_snapshot) = 'object'),
  constraint orders_delivery_snapshot_object check (jsonb_typeof(delivery_snapshot) = 'object'),
  constraint orders_customer_email_not_blank check (length(btrim(customer_email)) > 0),
  constraint orders_customer_name_not_blank check (length(btrim(customer_name)) > 0)
);

create index if not exists orders_owner_created_idx
  on store_private.orders (owner_id, created_at desc);

create index if not exists orders_owner_status_created_idx
  on store_private.orders (owner_id, order_status, created_at desc);

create index if not exists orders_customer_email_idx
  on store_private.orders (owner_id, lower(customer_email));

create table if not exists store_private.order_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_id uuid not null,
  product_id uuid not null,
  product_variant_id uuid,
  sku_snapshot text,
  product_name_snapshot text not null,
  variant_snapshot jsonb not null default '{}'::jsonb,
  item_snapshot jsonb not null default '{}'::jsonb,
  quantity integer not null,
  unit text not null default 'szt.',
  unit_price_net numeric(14,2) not null default 0,
  unit_price_gross numeric(14,2) not null default 0,
  discount_gross numeric(14,2) not null default 0,
  tax_rate numeric(7,4),
  tax_amount numeric(14,2) not null default 0,
  line_total_gross numeric(14,2) not null,
  created_at timestamptz not null default now(),
  constraint order_items_owner_id_id_uq unique (owner_id, id),
  constraint order_items_quantity_positive check (quantity > 0),
  constraint order_items_tax_rate_range check (tax_rate is null or (tax_rate >= 0 and tax_rate <= 100)),
  constraint order_items_name_not_blank check (length(btrim(product_name_snapshot)) > 0),
  constraint order_items_unit_not_blank check (length(btrim(unit)) > 0),
  constraint order_items_amounts_nonnegative check (
    unit_price_net >= 0 and unit_price_gross >= 0
    and discount_gross >= 0 and tax_amount >= 0 and line_total_gross >= 0
  ),
  constraint order_items_snapshot_objects check (
    jsonb_typeof(variant_snapshot) = 'object'
    and jsonb_typeof(item_snapshot) = 'object'
  ),
  constraint order_items_order_fk
    foreign key (owner_id, order_id)
    references store_private.orders (owner_id, id)
    on delete restrict,
  constraint order_items_fsm_product_fk
    foreign key (owner_id, product_id)
    references fsm.products (owner_id, id)
    on delete restrict,
  constraint order_items_variant_fk
    foreign key (owner_id, product_variant_id)
    references store_private.product_variants (owner_id, id)
    on delete set null (product_variant_id)
);

create index if not exists order_items_order_idx
  on store_private.order_items (owner_id, order_id);

create index if not exists order_items_product_idx
  on store_private.order_items (owner_id, product_id);

create table if not exists store_private.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_id uuid not null,
  order_item_id uuid not null,
  product_id uuid not null,
  quantity_reserved integer not null,
  quantity_fulfilled integer not null default 0,
  reservation_status text not null default 'reserved',
  reserved_at timestamptz not null default now(),
  released_at timestamptz,
  fulfilled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_reservations_qty_check check (
    quantity_reserved > 0
    and quantity_fulfilled >= 0
    and quantity_fulfilled <= quantity_reserved
  ),
  constraint stock_reservations_status_check
    check (reservation_status in ('reserved', 'partially_fulfilled', 'fulfilled', 'released')),
  constraint stock_reservations_order_item_uq unique (owner_id, order_item_id),
  constraint stock_reservations_order_fk
    foreign key (owner_id, order_id)
    references store_private.orders (owner_id, id)
    on delete restrict,
  constraint stock_reservations_order_item_fk
    foreign key (owner_id, order_item_id)
    references store_private.order_items (owner_id, id)
    on delete restrict,
  constraint stock_reservations_product_fk
    foreign key (owner_id, product_id)
    references fsm.products (owner_id, id)
    on delete restrict
);

create index if not exists stock_reservations_active_product_idx
  on store_private.stock_reservations (owner_id, product_id)
  where reservation_status in ('reserved', 'partially_fulfilled');

create index if not exists stock_reservations_order_idx
  on store_private.stock_reservations (owner_id, order_id);

create table if not exists store_private.payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_id uuid not null,
  provider text not null default 'tpay',
  provider_transaction_id text,
  provider_transaction_ref text,
  amount numeric(14,2) not null,
  currency char(3) not null default 'PLN',
  payment_status text not null default 'pending',
  idempotency_key text not null,
  provider_payload jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_amount_positive check (amount > 0),
  constraint payments_idempotency_not_blank check (length(btrim(idempotency_key)) > 0),
  constraint payments_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint payments_provider_check check (provider in ('tpay')),
  constraint payments_status_check check (
    payment_status in ('pending', 'paid', 'failed', 'partially_refunded', 'refunded', 'disputed')
  ),
  constraint payments_owner_idempotency_uq unique (owner_id, idempotency_key),
  constraint payments_order_fk
    foreign key (owner_id, order_id)
    references store_private.orders (owner_id, id)
    on delete restrict
);

create unique index if not exists payments_provider_transaction_uq
  on store_private.payments (provider, provider_transaction_id)
  where provider_transaction_id is not null;

create index if not exists payments_order_created_idx
  on store_private.payments (owner_id, order_id, created_at desc);

create table if not exists store_private.shipments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_id uuid not null,
  provider text not null default 'furgonetka',
  provider_package_id text,
  carrier_service_id text,
  carrier_name text,
  tracking_number text,
  shipment_status text not null default 'not_created',
  package_snapshot jsonb not null default '{}'::jsonb,
  label_storage_path text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  dispatched_at timestamptz,
  delivered_at timestamptz,
  constraint shipments_provider_check check (provider in ('furgonetka')),
  constraint shipments_status_check check (
    shipment_status in (
      'not_created', 'created', 'label_ready', 'dispatched',
      'delivered', 'cancelled', 'failed', 'returned'
    )
  ),
  constraint shipments_snapshot_object check (jsonb_typeof(package_snapshot) = 'object'),
  constraint shipments_owner_idempotency_uq unique (owner_id, idempotency_key),
  constraint shipments_order_fk
    foreign key (owner_id, order_id)
    references store_private.orders (owner_id, id)
    on delete restrict
);

create unique index if not exists shipments_provider_package_uq
  on store_private.shipments (provider, provider_package_id)
  where provider_package_id is not null;

create index if not exists shipments_order_created_idx
  on store_private.shipments (owner_id, order_id, created_at desc);

create table if not exists store_private.order_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_id uuid not null,
  event_type text not null,
  actor_type text not null,
  actor_user_id uuid,
  previous_state jsonb,
  new_state jsonb,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint order_events_event_type_not_blank check (length(btrim(event_type)) > 0),
  constraint order_events_actor_type_check
    check (actor_type in ('system', 'customer', 'staff', 'payment_provider', 'shipping_provider')),
  constraint order_events_details_object check (jsonb_typeof(details) = 'object'),
  constraint order_events_order_fk
    foreign key (owner_id, order_id)
    references store_private.orders (owner_id, id)
    on delete restrict
);

create index if not exists order_events_order_created_idx
  on store_private.order_events (owner_id, order_id, created_at, id);

create table if not exists store_private.webhook_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  provider text not null,
  provider_event_id text not null,
  event_type text,
  signature_verified boolean not null default false,
  processing_status text not null default 'received',
  payload_hash text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  constraint webhook_events_provider_event_not_blank check (
    length(btrim(provider_event_id)) > 0
  ),
  constraint webhook_events_provider_check check (provider in ('tpay', 'furgonetka')),
  constraint webhook_events_status_check
    check (processing_status in ('received', 'verified', 'processed', 'ignored', 'failed')),
  constraint webhook_events_provider_event_uq unique (provider, provider_event_id)
);

create index if not exists webhook_events_status_received_idx
  on store_private.webhook_events (processing_status, received_at);

-- Private schema: enable and force RLS on every table. No policies are created:
-- direct access is denied. Future reviewed SECURITY DEFINER functions form
-- the only intended access path.
do $$
declare
  t record;
begin
  for t in
    select tablename
    from pg_tables
    where schemaname = 'store_private'
  loop
    execute format('alter table store_private.%I enable row level security', t.tablename);
    execute format('alter table store_private.%I force row level security', t.tablename);
    execute format(
      'revoke all on table store_private.%I from public, anon, authenticated, service_role',
      t.tablename
    );
  end loop;
end
$$;

alter default privileges in schema store_private
  revoke all on tables from public, anon, authenticated, service_role;

commit;

-- POST-MIGRATION VERIFICATION (run separately in staging):
-- select schemaname, tablename, rowsecurity, forcerowsecurity
-- from pg_tables t
-- join pg_class c on c.relname = t.tablename
-- join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.schemaname
-- where t.schemaname = 'store_private' order by t.tablename;
--
-- Confirm store_private is NOT in Supabase exposed schemas.
-- Confirm anon/authenticated/service_role have no direct table privileges.
-- Do not deploy application code until backend RPCs, ownership resolution,
-- order numbering, tax rules and end-to-end concurrency tests are designed.
