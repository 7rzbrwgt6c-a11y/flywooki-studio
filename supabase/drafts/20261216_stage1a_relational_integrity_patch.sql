-- FSM CLIENT / Stage 1A — relational integrity follow-up
-- Date: 2026-12-16
--
-- STATUS: DRAFT / LOCAL-ONLY / NOT FOR PRODUCTION.
-- Run only after:
--   1) restoring the FSM baseline into a disposable local Supabase database;
--   2) applying 20261207100000_store_private_stage1a.sql locally;
--   3) applying 20261215_stage1a_review_patch.sql locally.
--
-- This patch closes cross-reference gaps between:
--   - order_items.product_id and product_variants.product_id;
--   - stock_reservations.order_id/order_item_id/product_id.
--
-- It also tightens state consistency for reservations and webhook events.
-- It does NOT implement the shared stock reservation / stock issue lock.
-- It does NOT create Storage buckets, API functions, or provider integrations.

begin;

-- A variant selected for an order line must belong to exactly the same base
-- FSM product that the order line references. The composite unique key is
-- required as the target of the composite foreign key.
alter table store_private.product_variants
  add constraint product_variants_owner_variant_product_uq
  unique (owner_id, id, product_id);

-- A reservation must reference the exact order line and exact product on that
-- line. This also ensures the reservation's order_id matches that line's order.
alter table store_private.order_items
  add constraint order_items_owner_order_id_product_uq
  unique (owner_id, order_id, id, product_id);

-- Replace the weaker variant FK that checked owner + variant only.
alter table store_private.order_items
  drop constraint order_items_variant_fk;

alter table store_private.order_items
  add constraint order_items_variant_product_fk
  foreign key (owner_id, product_variant_id, product_id)
  references store_private.product_variants (owner_id, id, product_id)
  on delete set null (product_variant_id);

-- Replace two independent reservation FKs with one composite relationship.
-- The target order_items row is already tied to orders and fsm.products.
alter table store_private.stock_reservations
  drop constraint stock_reservations_order_fk;

alter table store_private.stock_reservations
  drop constraint stock_reservations_order_item_fk;

alter table store_private.stock_reservations
  add constraint stock_reservations_order_item_product_fk
  foreign key (owner_id, order_id, order_item_id, product_id)
  references store_private.order_items (owner_id, order_id, id, product_id)
  on delete restrict;

-- Enforce semantic consistency between reservation status and fulfilled qty.
alter table store_private.stock_reservations
  add constraint stock_reservations_status_fulfillment_check
  check (
    (reservation_status = 'reserved' AND quantity_fulfilled = 0)
    OR
    (reservation_status = 'partially_fulfilled'
      AND quantity_fulfilled > 0
      AND quantity_fulfilled < quantity_reserved)
    OR
    (reservation_status = 'fulfilled'
      AND quantity_fulfilled = quantity_reserved)
    OR
    (reservation_status = 'released'
      AND quantity_fulfilled < quantity_reserved)
  );

-- An event may be marked verified/processed only after signature verification
-- and successful correlation to a local owner. A processed event must carry
-- its processing timestamp.
alter table store_private.webhook_events
  add constraint webhook_events_verified_owner_check
  check (
    processing_status NOT IN ('verified', 'processed')
    OR (signature_verified = true AND owner_id IS NOT NULL)
  );

alter table store_private.webhook_events
  add constraint webhook_events_processed_at_check
  check (
    processing_status <> 'processed'
    OR processed_at IS NOT NULL
  );

commit;

-- POST-APPLY CHECKS (local database only):
-- 1) Verify all new constraints exist and are validated.
-- 2) Test that a variant of product B cannot be assigned to an order item
--    whose product_id is product A.
-- 3) Test that a stock reservation cannot pair an order from order X with
--    an order_item from order Y or with a different product_id.
-- 4) Test status/quantity pairs: reserved/0, partial/(0,reserved), fulfilled/
--    reserved, released/(0,reserved) are accepted; inconsistent pairs fail.
-- 5) Test received webhook with null owner and signature_verified=false is
--    accepted, while verified/processed without verified signature/owner fails.
-- 6) This patch still does not make stock reservation logic concurrent-safe.
