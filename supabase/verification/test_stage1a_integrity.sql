-- FSM CLIENT / Stage 1A integrity behavior tests
-- LOCAL ONLY. All fixtures are rolled back at the end.
-- Preconditions:
--   - FSM DDL baseline restored locally;
--   - Stage 1A base migration applied locally;
--   - 20261215_stage1a_review_patch.sql applied locally;
--   - 20261216_stage1a_relational_integrity_patch.sql applied locally.
--
-- Run against the local Docker PostgreSQL only:
-- psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/test_stage1a_integrity.sql

begin;

do $test$
declare
  v_owner uuid := gen_random_uuid();
  v_other_owner uuid := gen_random_uuid();

  v_product_a uuid := gen_random_uuid();
  v_product_b uuid := gen_random_uuid();

  v_publication uuid := gen_random_uuid();
  v_variant_b uuid := gen_random_uuid();

  v_order_a uuid := gen_random_uuid();
  v_order_b uuid := gen_random_uuid();
  v_order_c uuid := gen_random_uuid();
  v_other_order uuid := gen_random_uuid();

  v_item_a uuid := gen_random_uuid();
  v_item_b uuid := gen_random_uuid();
  v_item_c uuid := gen_random_uuid();

  v_sales_doc_a uuid := gen_random_uuid();
  v_sales_doc_b uuid := gen_random_uuid();

  v_request uuid := gen_random_uuid();
begin
  -- Minimal local fixtures. These rows are rolled back after the test.
  insert into fsm.products (id, owner_id, name)
  values
    (v_product_a, v_owner, 'LOCAL TEST PRODUCT A'),
    (v_product_b, v_owner, 'LOCAL TEST PRODUCT B');

  insert into store_private.product_publication
    (id, owner_id, slug, title)
  values
    (v_publication, v_owner, 'local-integrity-test', 'Local integrity test');

  insert into store_private.product_variants
    (id, owner_id, publication_id, product_id, variant_label)
  values
    (v_variant_b, v_owner, v_publication, v_product_b, 'Variant belongs to product B');

  insert into store_private.orders
    (id, owner_id, order_number, idempotency_key, customer_email, customer_name, delivery_method)
  values
    (v_order_a, v_owner, 'LOCAL-TEST-A', 'local-idem-a', 'a@example.invalid', 'Local Test A', 'personal_pickup'),
    (v_order_b, v_owner, 'LOCAL-TEST-B', 'local-idem-b', 'b@example.invalid', 'Local Test B', 'personal_pickup'),
    (v_order_c, v_owner, 'LOCAL-TEST-C', 'local-idem-c', 'c@example.invalid', 'Local Test C', 'personal_pickup'),
    (v_other_order, v_other_owner, 'LOCAL-TEST-OTHER', 'local-idem-other', 'other@example.invalid', 'Local Test Other', 'personal_pickup');

  insert into fsm.sales_documents (id, owner_id)
  values
    (v_sales_doc_a, v_owner),
    (v_sales_doc_b, v_owner);

  insert into fsm.sales_documents (id, owner_id)
  values (gen_random_uuid(), v_other_owner);

  insert into store_private.order_items
    (id, owner_id, order_id, product_id, product_name_snapshot, quantity,
     unit_price_net, unit_price_gross, tax_amount, line_total_gross)
  values
    (v_item_a, v_owner, v_order_a, v_product_a, 'Product A snapshot', 1, 10, 10, 0, 10),
    (v_item_b, v_owner, v_order_b, v_product_b, 'Product B snapshot', 2, 20, 20, 0, 40),
    (v_item_c, v_owner, v_order_c, v_product_a, 'Product A second snapshot', 1, 10, 10, 0, 10);

  -- Valid variant-to-product relationship must be accepted.
  update store_private.order_items
     set product_variant_id = v_variant_b
   where owner_id = v_owner and id = v_item_b;

  -- A variant belonging to product B must not be assigned to product A.
  begin
    insert into store_private.order_items
      (owner_id, order_id, product_id, product_variant_id,
       product_name_snapshot, quantity, line_total_gross)
    values
      (v_owner, v_order_a, v_product_a, v_variant_b,
       'Invalid variant/product pair', 1, 10);
    raise exception 'TEST FAILED: variant/product mismatch was accepted';
  exception
    when foreign_key_violation then
      raise notice 'PASS: variant must belong to the same product as order item';
  end;

  -- A stock reservation must point to the exact order, item and product.
  begin
    insert into store_private.stock_reservations
      (owner_id, order_id, order_item_id, product_id, quantity_reserved)
    values
      (v_owner, v_order_a, v_item_a, v_product_b, 1);
    raise exception 'TEST FAILED: reservation product mismatch was accepted';
  exception
    when foreign_key_violation then
      raise notice 'PASS: reservation product must match order item product';
  end;

  begin
    insert into store_private.stock_reservations
      (owner_id, order_id, order_item_id, product_id, quantity_reserved)
    values
      (v_owner, v_order_b, v_item_a, v_product_a, 1);
    raise exception 'TEST FAILED: reservation order mismatch was accepted';
  exception
    when foreign_key_violation then
      raise notice 'PASS: reservation order must match order item order';
  end;

  -- Valid reservation and partial fulfillment status are accepted.
  insert into store_private.stock_reservations
    (owner_id, order_id, order_item_id, product_id, quantity_reserved)
  values (v_owner, v_order_a, v_item_a, v_product_a, 2);

  insert into store_private.stock_reservations
    (owner_id, order_id, order_item_id, product_id,
     quantity_reserved, quantity_fulfilled, reservation_status)
  values (v_owner, v_order_b, v_item_b, v_product_b, 2, 1, 'partially_fulfilled');

  -- Inconsistent fulfilled state must be rejected.
  begin
    insert into store_private.stock_reservations
      (owner_id, order_id, order_item_id, product_id,
       quantity_reserved, quantity_fulfilled, reservation_status)
    values (v_owner, v_order_b, gen_random_uuid(), v_product_b, 1, 0, 'fulfilled');
    raise exception 'TEST FAILED: inconsistent reservation state was accepted';
  exception
    when foreign_key_violation then
      -- This row has a missing order_item; use a second attempt with a real
      -- order item in a nested sub-block below to isolate the status CHECK.
      raise notice 'NOTE: missing order_item correctly rejected before status test';
  end;

  begin
    insert into store_private.stock_reservations
      (owner_id, order_id, order_item_id, product_id,
       quantity_reserved, quantity_fulfilled, reservation_status)
    values (v_owner, v_order_c, v_item_c, v_product_a, 1, 0, 'fulfilled');
    raise exception 'TEST FAILED: fulfilled with zero quantity was accepted';
  exception
    when check_violation then
      raise notice 'PASS: fulfilled reservation requires full fulfilled quantity';
  end;

  -- A received webhook may be unverified and have no owner yet.
  insert into store_private.webhook_events
    (owner_id, provider, provider_event_id, processing_status, signature_verified)
  values (null, 'tpay', 'local-event-received', 'received', false);

  -- Verified event requires a valid signature and correlated owner.
  begin
    insert into store_private.webhook_events
      (owner_id, provider, provider_event_id, processing_status, signature_verified)
    values (null, 'tpay', 'local-event-invalid-verified', 'verified', false);
    raise exception 'TEST FAILED: unverified webhook reached verified state';
  exception
    when check_violation then
      raise notice 'PASS: unverified webhook cannot be marked verified';
  end;

  -- Processed events also require processed_at.
  begin
    insert into store_private.webhook_events
      (owner_id, provider, provider_event_id, processing_status, signature_verified)
    values (v_owner, 'tpay', 'local-event-missing-processed-at', 'processed', true);
    raise exception 'TEST FAILED: processed webhook without timestamp was accepted';
  exception
    when check_violation then
      raise notice 'PASS: processed webhook requires processed_at';
  end;

  insert into store_private.webhook_events
    (owner_id, provider, provider_event_id, processing_status, signature_verified, processed_at)
  values (v_owner, 'tpay', 'local-event-processed', 'processed', true, now());

  -- A valid order-to-sales-document mapping is accepted.
  insert into store_private.order_sales_documents
    (owner_id, order_id, sales_document_id)
  values (v_owner, v_order_a, v_sales_doc_a);

  -- One order cannot map to two sales documents.
  begin
    insert into store_private.order_sales_documents
      (owner_id, order_id, sales_document_id)
    values (v_owner, v_order_a, v_sales_doc_b);
    raise exception 'TEST FAILED: duplicate order mapping was accepted';
  exception
    when unique_violation then
      raise notice 'PASS: one order maps to at most one FSM sales document';
  end;

  -- A tenant cannot map a document belonging to another tenant.
  begin
    insert into store_private.order_sales_documents
      (owner_id, order_id, sales_document_id)
    values (v_other_owner, v_other_order, v_sales_doc_a);
    raise exception 'TEST FAILED: cross-owner sales document mapping was accepted';
  exception
    when foreign_key_violation then
      raise notice 'PASS: sales-document mapping is owner-scoped';
  end;

  -- A custom print request and its file metadata can be recorded.
  insert into store_private.custom_print_requests
    (id, owner_id, request_number, idempotency_key, customer_name,
     customer_email, request_description)
  values
    (v_request, v_owner, 'LOCAL-PRINT-1', 'local-print-idem-1',
     'Local test customer', 'print@example.invalid', 'Local test file request');

  insert into store_private.custom_print_request_files
    (owner_id, request_id, storage_path, original_filename, mime_type, file_size_bytes)
  values
    (v_owner, v_request, 'local-test/' || v_request::text || '/model.stl',
     'model.stl', 'application/octet-stream', 1024);

  -- Empty order idempotency key must be rejected.
  begin
    insert into store_private.orders
      (owner_id, order_number, idempotency_key, customer_email, customer_name, delivery_method)
    values
      (v_owner, 'LOCAL-TEST-BLANK', '   ', 'blank@example.invalid', 'Blank Key', 'personal_pickup');
    raise exception 'TEST FAILED: blank order idempotency key was accepted';
  exception
    when check_violation then
      raise notice 'PASS: blank order idempotency key is rejected';
  end;

  raise notice 'ALL LOCAL STAGE 1A INTEGRITY TESTS PASSED';
end
$test$;

rollback;
