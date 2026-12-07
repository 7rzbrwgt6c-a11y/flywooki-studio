-- FSM CLIENT / Stage 1A preflight
-- READ-ONLY diagnostics. Safe to run in Supabase SQL Editor.
-- Does not create, alter, update or delete any database object or row.

-- 1) Confirm required existing columns and their actual PostgreSQL types.
select
  a.attname as column_name,
  format_type(a.atttypid, a.atttypmod) as data_type,
  a.attnotnull as not_null,
  pg_get_expr(d.adbin, d.adrelid) as default_expression
from pg_attribute a
join pg_class c on c.oid = a.attrelid
join pg_namespace n on n.oid = c.relnamespace
left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
where n.nspname = 'fsm'
  and c.relname = 'products'
  and a.attnum > 0
  and not a.attisdropped
order by a.attnum;

-- 2) Confirm products(owner_id, id) has a valid unique index/constraint.
select
  i.indexrelid::regclass as index_name,
  i.indisunique as is_unique,
  i.indisvalid as is_valid,
  pg_get_indexdef(i.indexrelid) as index_definition
from pg_index i
join pg_class t on t.oid = i.indrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'fsm'
  and t.relname = 'products'
  and i.indisunique
order by i.indexrelid::regclass::text;

-- 3) Check the Supabase roles expected by the draft migration.
select
  r.rolname,
  r.rolbypassrls,
  r.rolcanlogin
from pg_roles r
where r.rolname in ('anon', 'authenticated', 'service_role', 'postgres')
order by r.rolname;

-- 4) Confirm current RLS state and policies on existing FSM product table.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  p.polname as policy_name,
  p.polcmd as policy_command,
  pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expression
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'fsm'
  and c.relname = 'products'
order by p.polname;

-- 5) Check grants on fsm.products (do not assume role names imply access).
select
  grantee,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'fsm'
  and table_name = 'products'
  and grantee in ('anon', 'authenticated', 'service_role', 'postgres')
order by grantee, privilege_type;

-- 6) Confirm PostgreSQL version. The migration uses column-list
-- ON DELETE SET NULL syntax (PostgreSQL 15+).
select current_setting('server_version') as server_version,
       current_setting('server_version_num')::integer as server_version_num;

-- 7) Check whether store_private already exists (prevents assuming clean state).
select
  n.nspname as schema_name,
  pg_get_userbyid(n.nspowner) as schema_owner
from pg_namespace n
where n.nspname = 'store_private';

-- 8) Existing FSM owner IDs and products composite-key data sanity.
-- Since products.id is expected to be globally unique, duplicate pairs should be zero.
select
  count(*) as product_rows,
  count(*) filter (where owner_id is null) as null_owner_rows,
  count(*) - count(distinct (owner_id, id)) as duplicate_owner_product_pairs
from fsm.products;
