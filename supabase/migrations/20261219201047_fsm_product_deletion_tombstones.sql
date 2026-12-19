-- Durable server-side deletion markers prevent older client copies from resurrecting products.
alter table fsm.products
  add column if not exists deleted_at timestamptz;

create table if not exists fsm.deleted_products (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id uuid not null,
  cn_code text,
  product_name text,
  deleted_at timestamptz not null default now(),
  primary key (owner_id, product_id)
);

create index if not exists deleted_products_owner_cn_idx
  on fsm.deleted_products (owner_id, cn_code)
  where cn_code is not null;

alter table fsm.deleted_products enable row level security;

drop policy if exists deleted_products_owner_select on fsm.deleted_products;
create policy deleted_products_owner_select
  on fsm.deleted_products for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists deleted_products_owner_insert on fsm.deleted_products;
create policy deleted_products_owner_insert
  on fsm.deleted_products for insert to authenticated
  with check (owner_id = (select auth.uid()));

revoke all on fsm.deleted_products from anon, authenticated;
grant select, insert on fsm.deleted_products to authenticated;

-- Preserve old archive markers as durable tombstones before deploying the client fix.
insert into fsm.deleted_products (owner_id, product_id, cn_code, product_name, deleted_at)
select p.owner_id,
       p.id,
       nullif(upper(regexp_replace(btrim(coalesce(p.cn_code, '')), '\s+', '', 'g')), ''),
       p.name,
       coalesce(p.updated_at, now())
from fsm.products p
where p.active = false
on conflict (owner_id, product_id) do nothing;

update fsm.products
set deleted_at = coalesce(deleted_at, updated_at, now())
where active = false;

create or replace function fsm.guard_deleted_product_resurrection()
returns trigger
language plpgsql
set search_path = pg_catalog, fsm
as $$
declare
  normalized_cn text;
begin
  normalized_cn := nullif(upper(regexp_replace(btrim(coalesce(new.cn_code, '')), '\s+', '', 'g')), '');

  if tg_op = 'UPDATE' then
    if old.deleted_at is not null then
      if new.deleted_at is null or new.active is distinct from false then
        raise exception using errcode = '23514', message = 'product_has_deletion_tombstone';
      end if;
      return new;
    end if;

    if old.active is false and new.active is true then
      raise exception using errcode = '23514', message = 'product_has_deletion_tombstone';
    end if;

    -- Older clients archive by setting active=false. Convert that transition into
    -- the same durable tombstone so any other client cannot reactivate it.
    if old.active is distinct from false and new.active is false then
      insert into fsm.deleted_products (owner_id, product_id, cn_code, product_name)
      values (
        new.owner_id,
        new.id,
        normalized_cn,
        new.name
      )
      on conflict (owner_id, product_id) do nothing;
      new.deleted_at := coalesce(new.deleted_at, now());
      return new;
    end if;

    -- The delete RPC performs this explicit transition after inserting the marker.
    if new.deleted_at is not null and new.active is false then
      return new;
    end if;
  end if;

  if exists (
    select 1
    from fsm.deleted_products tombstone
    where tombstone.owner_id = new.owner_id
      and (tombstone.product_id = new.id
        or (normalized_cn is not null and tombstone.cn_code = normalized_cn))
  ) then
    raise exception using errcode = '23514', message = 'product_has_deletion_tombstone';
  end if;

  return new;
end;
$$;

revoke all on function fsm.guard_deleted_product_resurrection() from public, anon, authenticated;

drop trigger if exists products_guard_deleted_resurrection on fsm.products;
create trigger products_guard_deleted_resurrection
  before insert or update on fsm.products
  for each row execute function fsm.guard_deleted_product_resurrection();
create or replace function fsm.delete_product(p_product_id uuid)
returns text
language plpgsql
security invoker
set search_path = pg_catalog, fsm
as $$
declare
  product_row fsm.products%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'authentication_required';
  end if;

  select * into product_row
  from fsm.products
  where id = p_product_id and owner_id = auth.uid()
  for update;

  if not found then
    return 'not_found';
  end if;

  insert into fsm.deleted_products (owner_id, product_id, cn_code, product_name)
  values (
    product_row.owner_id,
    product_row.id,
    nullif(upper(regexp_replace(btrim(coalesce(product_row.cn_code, '')), '\s+', '', 'g')), ''),
    product_row.name
  )
  on conflict (owner_id, product_id) do nothing;

  -- Product image rows point to separately stored Storage objects; retain them with the tombstone.
  if exists (
    select 1 from fsm.product_images
    where owner_id = auth.uid() and product_id = product_row.id
  ) then
    update fsm.products
    set active = false, deleted_at = coalesce(deleted_at, now()), updated_at = now()
    where id = product_row.id and owner_id = auth.uid();
    return 'marked_deleted';
  end if;

  begin
    delete from fsm.products
    where id = product_row.id and owner_id = auth.uid();
    if found then
      return 'deleted';
    end if;
  exception when foreign_key_violation then
    -- The failed DELETE is rolled back as a statement; dependent history remains intact.
    update fsm.products
    set active = false, deleted_at = coalesce(deleted_at, now()), updated_at = now()
    where id = product_row.id and owner_id = auth.uid();
    return 'marked_deleted';
  end;

  return 'not_found';
end;
$$;

revoke all on function fsm.delete_product(uuid) from public, anon;
grant execute on function fsm.delete_product(uuid) to authenticated;

