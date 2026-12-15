-- FSM CLIENT / Stage 1A — reviewed local-only follow-up patch
-- Date: 2026-12-15
--
-- STATUS: DRAFT / NOT EXECUTED / NOT LOCALLY TESTED.
-- Apply only to a disposable local Supabase database AFTER the original
-- 20261207100000_store_private_stage1a.sql has been reviewed and applied there.
-- Never apply this patch to production.
--
-- This patch covers only:
--   1) order <-> FSM sales-document mapping,
--   2) inbound webhook correlation before owner assignment,
--   3) custom-print request and private file metadata.
--
-- IMPORTANT BLOCKER:
-- It does NOT implement the shared reservation/stock-issue guard. The existing
-- fsm.check_stock_balance() is SECURITY INVOKER and reads FSM stock operations.
-- The correct secure way for that function to read store_private reservations
-- must be selected and tested before the storefront can take paid orders.
--
-- STORAGE:
-- Create/configure the private bucket "fsm-custom-print-requests" separately
-- through Supabase Storage configuration. This SQL does not create a bucket
-- or Storage policies. Upload/download must be mediated by trusted server
-- functions (short-lived signed URLs); never make this bucket public.

begin;

-- Idempotency tokens must not be blank or whitespace-only.
alter table store_private.orders
  add constraint orders_idempotency_key_not_blank
  check (length(btrim(idempotency_key)) > 0);

-- A provider notification arrives before the application can safely infer its
-- tenant. owner_id is assigned only after signature verification and correlation
-- to an existing payment/order. A processed event must have an owner.
alter table store_private.webhook_events
  alter column owner_id drop not null;

alter table store_private.webhook_events
  add constraint webhook_events_processed_owner_check
  check (processing_status <> 'processed' or owner_id is not null);

-- One online order can create at most one FSM sales document; one FSM document
-- cannot be claimed by two online orders for the same owner.
create table store_private.order_sales_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  order_id uuid not null,
  sales_document_id uuid not null,
  created_at timestamptz not null default now(),

  constraint order_sales_documents_owner_order_uq
    unique (owner_id, order_id),
  constraint order_sales_documents_owner_sales_document_uq
    unique (owner_id, sales_document_id),

  constraint order_sales_documents_order_fk
    foreign key (owner_id, order_id)
    references store_private.orders (owner_id, id)
    on delete restrict,

  constraint order_sales_documents_fsm_document_fk
    foreign key (owner_id, sales_document_id)
    references fsm.sales_documents (owner_id, id)
    on delete restrict
);

create index order_sales_documents_sales_document_idx
  on store_private.order_sales_documents (owner_id, sales_document_id);

-- Custom-print requests are a quotation workflow, not an immediate SKU checkout.
-- owner_id is assigned by trusted server code; it must never be accepted from
-- an anonymous browser request.
create table store_private.custom_print_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  request_number text not null,
  idempotency_key text not null,
  customer_user_id uuid,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  request_description text not null,
  quantity integer not null default 1,
  material_preference text,
  color_preference text,
  finish_preference text,
  request_status text not null default 'submitted',
  quote_total_gross numeric(14,2),
  quote_currency char(3) not null default 'PLN',
  quote_valid_until timestamptz,
  customer_accepted_at timestamptz,
  converted_order_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint custom_print_requests_owner_id_id_uq
    unique (owner_id, id),
  constraint custom_print_requests_owner_number_uq
    unique (owner_id, request_number),
  constraint custom_print_requests_owner_idempotency_uq
    unique (owner_id, idempotency_key),
  constraint custom_print_requests_idempotency_not_blank
    check (length(btrim(idempotency_key)) > 0),
  constraint custom_print_requests_number_not_blank
    check (length(btrim(request_number)) > 0),
  constraint custom_print_requests_customer_name_not_blank
    check (length(btrim(customer_name)) > 0),
  constraint custom_print_requests_customer_email_not_blank
    check (length(btrim(customer_email)) > 0),
  constraint custom_print_requests_description_not_blank
    check (length(btrim(request_description)) > 0),
  constraint custom_print_requests_quantity_positive
    check (quantity > 0),
  constraint custom_print_requests_currency_format
    check (quote_currency ~ '^[A-Z]{3}$'),
  constraint custom_print_requests_quote_nonnegative
    check (quote_total_gross is null or quote_total_gross >= 0),
  constraint custom_print_requests_status_check
    check (request_status in (
      'submitted', 'in_review', 'quote_ready', 'accepted',
      'declined', 'expired', 'converted', 'cancelled'
    )),
  constraint custom_print_requests_converted_order_fk
    foreign key (owner_id, converted_order_id)
    references store_private.orders (owner_id, id)
    on delete restrict
);

create index custom_print_requests_owner_status_created_idx
  on store_private.custom_print_requests (owner_id, request_status, created_at desc);

create table store_private.custom_print_request_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  request_id uuid not null,
  storage_bucket text not null default 'fsm-custom-print-requests',
  storage_path text not null,
  original_filename text not null,
  mime_type text not null,
  file_size_bytes bigint not null,
  sha256_hex text,
  created_at timestamptz not null default now(),

  constraint custom_print_request_files_bucket_check
    check (storage_bucket = 'fsm-custom-print-requests'),
  constraint custom_print_request_files_path_not_blank
    check (length(btrim(storage_path)) > 0),
  constraint custom_print_request_files_filename_not_blank
    check (length(btrim(original_filename)) > 0),
  constraint custom_print_request_files_mime_not_blank
    check (length(btrim(mime_type)) > 0),
  constraint custom_print_request_files_size_check
    check (file_size_bytes > 0),
  constraint custom_print_request_files_sha256_check
    check (sha256_hex is null or sha256_hex ~ '^[0-9a-f]{64}$'),
  constraint custom_print_request_files_path_uq
    unique (storage_bucket, storage_path),
  constraint custom_print_request_files_request_fk
    foreign key (owner_id, request_id)
    references store_private.custom_print_requests (owner_id, id)
    on delete restrict
);

create index custom_print_request_files_request_idx
  on store_private.custom_print_request_files (owner_id, request_id, created_at);

-- Private schema remains non-exposed and default-deny.
alter table store_private.order_sales_documents enable row level security;
alter table store_private.order_sales_documents force row level security;
alter table store_private.custom_print_requests enable row level security;
alter table store_private.custom_print_requests force row level security;
alter table store_private.custom_print_request_files enable row level security;
alter table store_private.custom_print_request_files force row level security;

revoke all on table
  store_private.order_sales_documents,
  store_private.custom_print_requests,
  store_private.custom_print_request_files
from public, anon, authenticated, service_role;

alter default privileges in schema store_private
  revoke all on tables from public, anon, authenticated, service_role;

commit;

-- POST-APPLY CHECKS (local database only):
-- 1) Verify all three new tables have relrowsecurity=true and relforcerowsecurity=true.
-- 2) Verify anon/authenticated/service_role have no direct privileges on them.
-- 3) Verify both order_sales_documents foreign keys use owner_id + id.
-- 4) Verify webhook_events.owner_id is nullable and processed events require owner_id.
-- 5) Verify the Storage bucket is private and no public read policy exists.
-- 6) Test duplicate order mapping, duplicate idempotency key and cross-owner
--    references: every invalid case must fail.
