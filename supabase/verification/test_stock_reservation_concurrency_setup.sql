-- FSM CLIENT / two-session stock-reservation concurrency test
-- LOCAL ONLY. Creates clearly marked fixtures and commits the opening stock.
-- Run only against the disposable LOCAL Supabase PostgreSQL database.
--
-- Test products are retained after the test to preserve immutable stock history.
-- The finish script releases the reservation and restores the second product to 5.

begin;

do $setup$
begin
  if exists (
    select 1 from fsm.products
    where id in (
      'd18c0000-0000-4000-8000-000000000002'::uuid,
      'd18c0000-0000-4000-8000-000000000003'::uuid
    )
  ) or exists (
    select 1 from fsm.stock_operations
    where id in (
      'd18c0000-0000-4000-8000-000000000006'::uuid,
      'd18c0000-0000-4000-8000-000000000009'::uuid,
      'd18c0000-0000-4000-8000-000000000010'::uuid,
      'd18c0000-0000-4000-8000-000000000011'::uuid,
      'd18c0000-0000-4000-8000-000000000012'::uuid
    )
  ) then
    raise exception 'Concurrency-test fixture UUID already exists. Do not rerun setup; choose fresh UUIDs or inspect the existing fixture.';
  end if;
end
$setup$;

insert into fsm.products (id, owner_id, name)
values
  ('d18c0000-0000-4000-8000-000000000002', 'd18c0000-0000-4000-8000-000000000001', 'LOCAL CONCURRENCY TEST A - reservation first'),
  ('d18c0000-0000-4000-8000-000000000003', 'd18c0000-0000-4000-8000-000000000001', 'LOCAL CONCURRENCY TEST B - stock issue first');

insert into store_private.orders
  (id, owner_id, order_number, idempotency_key, customer_email, customer_name, delivery_method)
values
  ('d18c0000-0000-4000-8000-000000000004', 'd18c0000-0000-4000-8000-000000000001', 'LOCAL-CONCURRENCY-A', 'local-concurrency-a-20261218', 'concurrency-a@example.invalid', 'Local concurrency test A', 'personal_pickup'),
  ('d18c0000-0000-4000-8000-000000000007', 'd18c0000-0000-4000-8000-000000000001', 'LOCAL-CONCURRENCY-B', 'local-concurrency-b-20261218', 'concurrency-b@example.invalid', 'Local concurrency test B', 'personal_pickup');

insert into store_private.order_items
  (id, owner_id, order_id, product_id, product_name_snapshot, quantity, line_total_gross)
values
  ('d18c0000-0000-4000-8000-000000000005', 'd18c0000-0000-4000-8000-000000000001', 'd18c0000-0000-4000-8000-000000000004', 'd18c0000-0000-4000-8000-000000000002', 'Concurrency test product A', 3, 0),
  ('d18c0000-0000-4000-8000-000000000008', 'd18c0000-0000-4000-8000-000000000001', 'd18c0000-0000-4000-8000-000000000007', 'd18c0000-0000-4000-8000-000000000003', 'Concurrency test product B', 3, 0);

insert into fsm.stock_operations
  (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
values
  ('d18c0000-0000-4000-8000-000000000006', 'd18c0000-0000-4000-8000-000000000001', 'd18c0000-0000-4000-8000-000000000002', 'purchase', 5, 'd18c0000-0000-4000-8000-000000000006', 'LOCAL CONCURRENCY TEST A: opening stock +5'),
  ('d18c0000-0000-4000-8000-000000000009', 'd18c0000-0000-4000-8000-000000000001', 'd18c0000-0000-4000-8000-000000000003', 'purchase', 5, 'd18c0000-0000-4000-8000-000000000009', 'LOCAL CONCURRENCY TEST B: opening stock +5');

commit;

select
  p.name,
  p.id as product_id,
  coalesce(sum(so.quantity_change), 0) as physical_stock
from fsm.products p
left join fsm.stock_operations so
  on so.owner_id = p.owner_id and so.product_id = p.id
where p.id in (
  'd18c0000-0000-4000-8000-000000000002'::uuid,
  'd18c0000-0000-4000-8000-000000000003'::uuid
)
group by p.name, p.id
order by p.name;
