-- FSM CLIENT / shared stock reservation guard behavior test
-- LOCAL ONLY. All fixtures and movements are rolled back.
--
-- Preconditions:
--   - FSM DDL baseline and all Stage 1A patches applied locally;
--   - 20261218_stock_reservation_guard.sql applied locally.
--
-- Run:
--   psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/test_stock_reservation_guard.sql

begin;

do $test$
declare
  v_owner uuid := gen_random_uuid();
  v_product uuid := gen_random_uuid();
  v_order_1 uuid := gen_random_uuid();
  v_order_2 uuid := gen_random_uuid();
  v_item_1 uuid := gen_random_uuid();
  v_item_2 uuid := gen_random_uuid();
  v_opening_op uuid := gen_random_uuid();
  v_free_issue_op uuid := gen_random_uuid();
  v_fulfil_issue_op uuid := gen_random_uuid();
  v_opening_stock bigint;
  v_final_stock bigint;
  v_active_reserved bigint;
begin
  -- Trigger guards must be SECURITY DEFINER, owned by postgres, and locked
  -- to an empty search_path. No client/server role gets direct EXECUTE.
  if not exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    join pg_catalog.pg_roles r on r.oid = p.proowner
    where n.nspname = 'fsm'
      and p.proname = 'check_stock_balance'
      and p.prokind = 'f'
      and p.prosecdef
      and r.rolname = 'postgres'
      and p.proconfig @> array['search_path=""']::text[]
  ) then
    raise exception 'TEST FAILED: fsm.check_stock_balance security configuration mismatch';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    join pg_catalog.pg_roles r on r.oid = p.proowner
    where n.nspname = 'store_private'
      and p.proname = 'guard_stock_reservation_balance'
      and p.prokind = 'f'
      and p.prosecdef
      and r.rolname = 'postgres'
      and p.proconfig @> array['search_path=""']::text[]
  ) then
    raise exception 'TEST FAILED: reservation guard security configuration mismatch';
  end if;

  if has_function_privilege('anon', 'fsm.check_stock_balance()', 'EXECUTE')
     or has_function_privilege('authenticated', 'fsm.check_stock_balance()', 'EXECUTE')
     or has_function_privilege('service_role', 'fsm.check_stock_balance()', 'EXECUTE')
     or has_function_privilege('anon', 'store_private.guard_stock_reservation_balance()', 'EXECUTE')
     or has_function_privilege('authenticated', 'store_private.guard_stock_reservation_balance()', 'EXECUTE')
     or has_function_privilege('service_role', 'store_private.guard_stock_reservation_balance()', 'EXECUTE') then
    raise exception 'TEST FAILED: a client/server role has direct EXECUTE on a trigger function';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'store_private'
      and c.relname = 'stock_reservations'
      and t.tgname = 'stock_reservations_balance_guard'
      and not t.tgisinternal
      and t.tgenabled <> 'D'
  ) then
    raise exception 'TEST FAILED: reservation balance trigger is missing or disabled';
  end if;

  raise notice 'PASS: shared stock guard functions are locked down and trigger is enabled';

  insert into fsm.products (id, owner_id, name)
  values (v_product, v_owner, 'LOCAL STOCK GUARD TEST PRODUCT');

  -- Physical stock = 5, all in the same FSM ledger used by ADMIN.
  insert into fsm.stock_operations
    (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
  values
    (v_opening_op, v_owner, v_product, 'purchase', 5, v_opening_op, 'LOCAL TEST opening +5');

  insert into store_private.orders
    (id, owner_id, order_number, idempotency_key, customer_email, customer_name, delivery_method)
  values
    (v_order_1, v_owner, 'LOCAL-STOCK-GUARD-1', 'local-stock-guard-idem-1', 'a@example.invalid', 'Local Stock Test 1', 'personal_pickup'),
    (v_order_2, v_owner, 'LOCAL-STOCK-GUARD-2', 'local-stock-guard-idem-2', 'b@example.invalid', 'Local Stock Test 2', 'personal_pickup');

  insert into store_private.order_items
    (id, owner_id, order_id, product_id, product_name_snapshot, quantity, line_total_gross)
  values
    (v_item_1, v_owner, v_order_1, v_product, 'Stock guard snapshot 1', 3, 0),
    (v_item_2, v_owner, v_order_2, v_product, 'Stock guard snapshot 2', 3, 0);

  -- Reserve 3 of 5 units. Physical ledger remains unchanged.
  insert into store_private.stock_reservations
    (owner_id, order_id, order_item_id, product_id, quantity_reserved)
  values (v_owner, v_order_1, v_item_1, v_product, 3);

  select coalesce(sum(quantity_change), 0)
    into v_opening_stock
  from fsm.stock_operations
  where owner_id = v_owner and product_id = v_product;

  if v_opening_stock <> 5 then
    raise exception 'TEST FAILED: reservation changed physical stock';
  end if;

  -- Over-reserving 3 more units must fail: total reservation would be 6 > 5.
  begin
    insert into store_private.stock_reservations
      (owner_id, order_id, order_item_id, product_id, quantity_reserved)
    values (v_owner, v_order_2, v_item_2, v_product, 3);
    raise exception 'TEST FAILED: reservation above physical stock was accepted';
  exception
    when check_violation then
      raise notice 'PASS: new reservations cannot exceed physical stock';
  end;

  -- FSM ADMIN's normal direct stock issue must not consume reserved units.
  -- -3 would leave physical 2 while 3 remain reserved.
  begin
    insert into fsm.stock_operations
      (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
    values
      (gen_random_uuid(), v_owner, v_product, 'sale', -3, gen_random_uuid(), 'LOCAL TEST blocked issue -3');
    raise exception 'TEST FAILED: ADMIN issue consumed reserved stock';
  exception
    when check_violation then
      raise notice 'PASS: stock issue is blocked when it would consume reserved units';
  end;

  -- ADMIN may still issue the 2 unreserved units, leaving exactly 3 reserved.
  insert into fsm.stock_operations
    (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
  values
    (v_free_issue_op, v_owner, v_product, 'sale', -2, v_free_issue_op, 'LOCAL TEST allowed free issue -2');

  -- Safe retry of the same stable operation ID must not re-apply the delta.
  insert into fsm.stock_operations
    (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
  values
    (v_free_issue_op, v_owner, v_product, 'sale', -2, v_free_issue_op, 'LOCAL TEST retry free issue -2')
  on conflict (id) do nothing;

  -- A trusted fulfillment transaction first reduces the active reservation,
  -- then writes the physical issue. Both statements are in this transaction.
  update store_private.stock_reservations
     set quantity_fulfilled = 3,
         reservation_status = 'fulfilled',
         fulfilled_at = now(),
         updated_at = now()
   where owner_id = v_owner
     and order_id = v_order_1
     and order_item_id = v_item_1;

  insert into fsm.stock_operations
    (id, owner_id, product_id, operation_type, quantity_change, reference_id, client_operation_id, notes)
  values
    (v_fulfil_issue_op, v_owner, v_product, 'sale', -3, v_order_1, v_fulfil_issue_op, 'LOCAL TEST fulfil reserved issue -3');

  -- Reservation audit rows cannot be deleted; release is a state transition.
  begin
    delete from store_private.stock_reservations
     where owner_id = v_owner
       and order_id = v_order_1
       and order_item_id = v_item_1;
    raise exception 'TEST FAILED: reservation audit row was deleted';
  exception
    when object_not_in_prerequisite_state then
      raise notice 'PASS: reservation audit row cannot be deleted';
  end;

  -- A physical issue below zero remains blocked.
  begin
    insert into fsm.stock_operations
      (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
    values
      (gen_random_uuid(), v_owner, v_product, 'sale', -1, gen_random_uuid(), 'LOCAL TEST physical underflow -1');
    raise exception 'TEST FAILED: negative physical stock was accepted';
  exception
    when check_violation then
      raise notice 'PASS: physical stock cannot become negative';
  end;

  select coalesce(sum(quantity_change), 0)
    into v_final_stock
  from fsm.stock_operations
  where owner_id = v_owner and product_id = v_product;

  select coalesce(sum(quantity_reserved - quantity_fulfilled), 0)
    into v_active_reserved
  from store_private.stock_reservations
  where owner_id = v_owner
    and product_id = v_product
    and reservation_status in ('reserved', 'partially_fulfilled');

  if v_final_stock <> 0 or v_active_reserved <> 0 then
    raise exception 'TEST FAILED: final physical/reserved state mismatch (physical %, reserved %)',
      v_final_stock, v_active_reserved;
  end if;

  raise notice 'PASS: reservation does not alter physical FSM stock balance';
  raise notice 'PASS: fulfillment reduces reservation and physical stock exactly once';
  raise notice 'ALL LOCAL STOCK RESERVATION GUARD TESTS PASSED';
end
$test$;

rollback;
