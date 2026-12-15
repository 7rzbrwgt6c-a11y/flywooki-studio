-- FSM production schema baseline capture
-- Project: cgjmsdoeiohzefucxrev (flywooki-studio-fsm)
-- READ ONLY: SELECT statements only. No DDL, DML, privilege changes or migration repair.
-- Run each query separately in Supabase SQL Editor and save the complete result set.
-- Do not export customer rows, stock rows, credentials, JWTs or Storage object contents.
--
-- For an actual DDL dump of the custom FSM schema, use the separate
-- supabase db dump command documented in docs/FSM_CLIENT_STAGE_1_BASELINE_CAPTURE.md.
-- The Supabase CLI dump excludes managed schemas such as auth and storage;
-- this file records relevant Storage bucket metadata and storage.objects policies.

-- 1) Non-system schemas, object inventory, RLS flags and view options.
select
  n.nspname as schema_name,
  c.relname as object_name,
  case c.relkind
    when 'r' then 'table'
    when 'p' then 'partitioned_table'
    when 'v' then 'view'
    when 'm' then 'materialized_view'
    else c.relkind::text
  end as object_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  c.reloptions as relation_options,
  pg_catalog.obj_description(c.oid, 'pg_class') as object_comment
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'fsm'
  and c.relkind in ('r','p','v','m')
order by n.nspname, c.relname;

-- 2) Exact column definitions for all FSM tables and views.
select
  n.nspname as schema_name,
  c.relname as object_name,
  a.attnum as ordinal_position,
  a.attname as column_name,
  pg_catalog.format_type(a.atttypid, a.atttypmod) as data_type,
  a.attnotnull as not_null,
  pg_catalog.pg_get_expr(d.adbin, d.adrelid) as default_expression,
  pg_catalog.col_description(c.oid, a.attnum) as column_comment,
  a.attgenerated as generated_kind
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
join pg_catalog.pg_attribute a on a.attrelid = c.oid
left join pg_catalog.pg_attrdef d
  on d.adrelid = c.oid and d.adnum = a.attnum
where n.nspname = 'fsm'
  and c.relkind in ('r','p','v','m')
  and a.attnum > 0
  and not a.attisdropped
order by c.relname, a.attnum;

-- 3) Primary keys, unique constraints, checks, and foreign keys.
select
  con.conrelid::regclass::text as source_object,
  con.conname as constraint_name,
  con.contype as constraint_type,
  pg_catalog.pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as validated
from pg_catalog.pg_constraint con
join pg_catalog.pg_class c on c.oid = con.conrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'fsm'
order by con.conrelid::regclass::text, con.contype, con.conname;

-- 4) Indexes, including validity and uniqueness.
select
  t.oid::regclass::text as table_name,
  i.indexrelid::regclass::text as index_name,
  i.indisprimary as is_primary,
  i.indisunique as is_unique,
  i.indisvalid as is_valid,
  pg_catalog.pg_get_indexdef(i.indexrelid) as index_definition
from pg_catalog.pg_index i
join pg_catalog.pg_class t on t.oid = i.indrelid
join pg_catalog.pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'fsm'
order by t.oid::regclass::text, i.indexrelid::regclass::text;

-- 5) All RLS policies in FSM, including USING and WITH CHECK expressions.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as check_expression
from pg_catalog.pg_policies
where schemaname = 'fsm'
order by tablename, policyname;

-- 6) Effective table privileges for client and server roles.
select
  c.relname as object_name,
  r.role_name,
  has_table_privilege(r.role_name, c.oid, 'SELECT') as can_select,
  has_table_privilege(r.role_name, c.oid, 'INSERT') as can_insert,
  has_table_privilege(r.role_name, c.oid, 'UPDATE') as can_update,
  has_table_privilege(r.role_name, c.oid, 'DELETE') as can_delete,
  has_table_privilege(r.role_name, c.oid, 'TRUNCATE') as can_truncate,
  has_table_privilege(r.role_name, c.oid, 'REFERENCES') as can_reference,
  has_table_privilege(r.role_name, c.oid, 'TRIGGER') as can_trigger
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
cross join (values ('anon'),('authenticated'),('service_role'),('postgres')) as r(role_name)
where n.nspname = 'fsm'
  and c.relkind in ('r','p','v','m')
order by c.relname, r.role_name;

-- 7) Schema USAGE and CREATE privileges.
select
  r.role_name,
  has_schema_privilege(r.role_name, 'fsm', 'USAGE') as fsm_usage,
  has_schema_privilege(r.role_name, 'fsm', 'CREATE') as fsm_create,
  case when exists (
    select 1 from pg_catalog.pg_namespace where nspname = 'store_private'
  ) then has_schema_privilege(r.role_name, 'store_private', 'USAGE')
    else false
  end as store_private_usage
from (values ('anon'),('authenticated'),('service_role'),('postgres')) as r(role_name)
order by r.role_name;

-- 8) View definitions and security options.
select
  c.oid::regclass::text as view_name,
  pg_catalog.pg_get_viewdef(c.oid, true) as view_definition,
  c.reloptions as view_options
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'fsm'
  and c.relkind in ('v','m')
order by c.relname;

-- 9) All application functions in the FSM schema.
select
  p.oid::regprocedure::text as function_signature,
  l.lanname as language,
  pg_catalog.pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer,
  p.provolatile as volatility,
  p.proconfig as function_settings,
  pg_catalog.pg_get_functiondef(p.oid) as function_definition
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid = p.pronamespace
join pg_catalog.pg_language l on l.oid = p.prolang
where n.nspname = 'fsm'
  and p.prokind = 'f'
order by p.proname, p.oid::regprocedure::text;

-- 10) FSM triggers and their function definitions.
select
  c.oid::regclass::text as table_name,
  t.tgname as trigger_name,
  t.tgenabled as enabled_state,
  pg_catalog.pg_get_triggerdef(t.oid, true) as trigger_definition,
  p.oid::regprocedure::text as trigger_function,
  pg_catalog.pg_get_functiondef(p.oid) as trigger_function_definition
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
join pg_catalog.pg_proc p on p.oid = t.tgfoid
where n.nspname = 'fsm'
  and not t.tgisinternal
order by c.relname, t.tgname;

-- 11) Storage bucket configuration only (no file/object records).
select
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
from storage.buckets
order by id;

-- 12) RLS policies on Storage objects.
select
  policyname,
  tablename,
  roles,
  cmd,
  qual as using_expression,
  with_check as check_expression
from pg_catalog.pg_policies
where schemaname = 'storage'
order by tablename, policyname;

-- 13) Extensions installed in the database.
select
  e.extname as extension_name,
  e.extversion as extension_version,
  n.nspname as extension_schema
from pg_catalog.pg_extension e
join pg_catalog.pg_namespace n on n.oid = e.extnamespace
order by e.extname;

-- 14) Migration tracking presence only; this query does not create or alter it.
select
  to_regclass('supabase_migrations.schema_migrations') is not null
    as migration_history_table_exists,
  exists (
    select 1 from pg_catalog.pg_namespace where nspname = 'supabase_migrations'
  ) as migration_schema_exists,
  exists (
    select 1 from pg_catalog.pg_namespace where nspname = 'store_private'
  ) as store_private_schema_exists;
