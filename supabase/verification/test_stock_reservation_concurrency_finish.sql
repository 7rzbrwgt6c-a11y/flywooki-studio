-- FSM CLIENT / finish and verify two-session concurrency test
-- LOCAL ONLY. Run only after BOTH concurrent scenarios returned the expected
-- check-violation errors and both contender transactions were rolled back.

begin;

do $verify$
declare
  stock_a bigint;
  reserved_a bigint;
  stock_b bigint;
  reserved_b bigint;
begin
  select coalesce(sum(quantity_change), 0)
    into stock_a
  from fsm.stock_operations
  where owner_id = 'd18c0000-0000-4000-8000-000000000001'
    and product_id = 'd18c0000-0000-4000-8000-000000000002';

  select coalesce(sum(quantity_reserved - quantity_fulfilled), 0)
    into reserved_a
  from store_private.stock_reservations
  where owner_id = 'd18c0000-0000-4000-8000-000000000001'
    and product_id = 'd18c0000-0000-4000-8000-000000000002'
    and reservation_status in ('reserved', 'partially_fulfilled');

  select coalesce(sum(quantity_change), 0)
    into stock_b
  from fsm.stock_operations
  where owner_id = 'd18c0000-0000-4000-8000-000000000001'
    and product_id = 'd18c0000-0000-4000-8000-000000000003';

  select coalesce(sum(quantity_reserved - quantity_fulfilled), 0)
    into reserved_b
  from store_private.stock_reservations
  where owner_id = 'd18c0000-0000-4000-8000-000000000001'
    and product_id = 'd18c0000-0000-4000-8000-000000000003'
    and reservation_status in ('reserved', 'partially_fulfilled');

  if stock_a <> 5 or reserved_a <> 3 or stock_b <> 2 or reserved_b <> 0 then
    raise exception 'CONCURRENCY TEST FAILED or incomplete. Expected A physical=5/reserved=3 and B physical=2/reserved=0. Actual A physical=%/reserved=%; B physical=%/reserved=%',
      stock_a, reserved_a, stock_b, reserved_b;
  end if;

  if exists (
    select 1 from fsm.stock_operations
    where id = 'd18c0000-0000-4000-8000-000000000010'::uuid
  ) then
    raise exception 'CONCURRENCY TEST FAILED: stock issue -3 was accepted in scenario A';
  end if;

  if exists (
    select 1 from store_private.stock_reservations
    where owner_id = 'd18c0000-0000-4000-8000-000000000001'
      and product_id = 'd18c0000-0000-4000-8000-000000000003'
      and order_id = 'd18c0000-0000-4000-8000-000000000007'
  ) then
    raise exception 'CONCURRENCY TEST FAILED: reservation 3 was accepted in scenario B';
  end if;
end
$verify$;

-- Return the committed fixture to a neutral local state:
-- reservation A is released; product B is replenished from 2 back to 5.
update store_private.stock_reservations
set reservation_status = 'released',
    updated_at = now()
where owner_id = 'd18c0000-0000-4000-8000-000000000001'
  and product_id = 'd18c0000-0000-4000-8000-000000000002'
  and order_id = 'd18c0000-0000-4000-8000-000000000004'
  and order_item_id = 'd18c0000-0000-4000-8000-000000000005'
  and reservation_status in ('reserved', 'partially_fulfilled');

insert into fsm.stock_operations
  (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
values
  ('d18c0000-0000-4000-8000-000000000012', 'd18c0000-0000-4000-8000-000000000001', 'd18c0000-0000-4000-8000-000000000003', 'purchase', 3, 'd18c0000-0000-4000-8000-000000000012', 'LOCAL CONCURRENCY TEST B: restore fixture stock +3');

commit;

select
  p.name,
  coalesce(sum(so.quantity_change), 0) as physical_stock,
  coalesce(max(r.active_reserved), 0) as active_reserved
from fsm.products p
left join fsm.stock_operations so
  on so.owner_id = p.owner_id and so.product_id = p.id
left join lateral (
  select sum(sr.quantity_reserved - sr.quantity_fulfilled) as active_reserved
  from store_private.stock_reservations sr
  where sr.owner_id = p.owner_id
    and sr.product_id = p.id
    and sr.reservation_status in ('reserved', 'partially_fulfilled')
) r on true
where p.id in (
  'd18c0000-0000-4000-8000-000000000002'::uuid,
  'd18c0000-0000-4000-8000-000000000003'::uuid
)
group by p.name
order by p.name;
