-- FSM CLIENT / Stage 1C — read-only audit of existing FSM sales and inventory backend
-- READ-ONLY: SELECT statements only. No schema or data changes.
-- Run each numbered query separately in Supabase SQL Editor and send every result.
-- Do not paste credentials, JWTs, API keys, or service_role secrets.

-- 1) Actual columns and PostgreSQL types for the authoritative sales/stock objects.
select
  n.nspname as schema_name,
  c.relname as object_name,
  c.relkind as object_kind,
  a.attnum as ordinal_position,
  a.attname as column_name,
  format_type(a.atttypid, a.atttypmod) as data_type,
  a.attnotnull as not_null,
  pg_get_expr(d.adbin, d.adrelid) as default_expression
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_attribute a on a.attrelid = c.oid
  and a.attnum > 0 and not a.attisdropped
left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
where n.nspname = 'fsm'
  and c.relname in ('sales_documents','sales_items','stock_operations','stock_balance')
order by c.relname, a.attnum;

-- 2) Constraints and indexes on those objects.
select
  c.relname as table_name,
  con.conname as constraint_name,
  con.contype as constraint_type,
  pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as is_validated
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'fsm'
  and c.relname in ('sales_documents','sales_items','stock_operations')
order by c.relname, con.contype, con.conname;

select
  t.relname as table_name,
  i.indexrelid::regclass as index_name,
  i.indisunique as is_unique,
  i.indisvalid as is_valid,
  pg_get_indexdef(i.indexrelid) as index_definition
from pg_index i
join pg_class t on t.oid = i.indrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'fsm'
  and t.relname in ('sales_documents','sales_items','stock_operations')
order by t.relname, i.indexrelid::regclass::text;

-- 3) Triggers on authoritative sales/stock tables, including trigger function source.
select
  c.relname as table_name,
  tg.tgname as trigger_name,
  tg.tgenabled as trigger_enabled_state,
  pg_get_triggerdef(tg.oid, true) as trigger_definition,
  p.oid::regprocedure as trigger_function,
  pg_get_functiondef(p.oid) as trigger_function_definition
from pg_trigger tg
join pg_class c on c.oid = tg.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = tg.tgfoid
where not tg.tgisinternal
  and n.nspname = 'fsm'
  and c.relname in ('sales_documents','sales_items','stock_operations')
order by c.relname, tg.tgname;

-- 4) stock_balance view definition and security options.
select
  c.oid::regclass as view_name,
  pg_get_viewdef(c.oid, true) as view_definition,
  c.reloptions as view_options,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'fsm'
  and c.relname = 'stock_balance'
  and c.relkind in ('v','m');

-- 5) RLS flags and policies on the relevant tables and view.
select
  c.relname as object_name,
  c.relkind as object_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  p.polname as policy_name,
  p.polcmd as policy_command,
  p.polpermissive as is_permissive,
  pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expression,
  array(select rolname from pg_roles where oid = any(p.polroles)) as policy_roles
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'fsm'
  and c.relname in ('sales_documents','sales_items','stock_operations','stock_balance')
order by c.relname, p.polname;

-- 6) Effective table privileges for the known Supabase roles.
-- has_table_privilege checks effective privileges (including inherited grants).
select
  obj.object_name,
  role_name,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'SELECT') as can_select,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'INSERT') as can_insert,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'UPDATE') as can_update,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'DELETE') as can_delete,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'TRUNCATE') as can_truncate,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'REFERENCES') as can_reference,
  has_table_privilege(role_name, 'fsm.' || obj.object_name, 'TRIGGER') as can_trigger
from (values ('sales_documents'),('sales_items'),('stock_operations'),('stock_balance')) as obj(object_name)
cross join (values ('anon'),('authenticated'),('service_role'),('postgres')) as roles(role_name)
order by obj.object_name, role_name;

-- 7) Every foreign key touching the sales/stock tables (incoming and outgoing).
select
  con.conrelid::regclass as source_table,
  con.conname as foreign_key_name,
  con.confrelid::regclass as referenced_table,
  pg_get_constraintdef(con.oid, true) as definition,
  con.convalidated as is_validated
from pg_constraint con
where con.contype = 'f'
  and (
    con.conrelid in (
      select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='fsm' and c.relname in ('sales_documents','sales_items','stock_operations')
    )
    or con.confrelid in (
      select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='fsm' and c.relname in ('sales_documents','sales_items','stock_operations')
    )
  )
order by source_table::text, con.conname;

-- 8) Functions in schema fsm whose names/source indicate stock or sales logic.
-- This complements (does not replace) the trigger-function definitions above.
select
  p.oid::regprocedure as function_signature,
  pg_get_function_result(p.oid) as return_type,
  p.prosecdef as security_definer,
  p.provolatile as volatility,
  p.proconfig as function_settings,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'fsm'
  and (
    p.proname ilike '%stock%'
    or p.proname ilike '%sales%'
    or p.proname ilike '%balance%'
    or pg_get_functiondef(p.oid) ilike '%stock_operations%'
  )
order by p.proname, p.oid::regprocedure::text;

-- 9) Check schema USAGE and whether store_private is exposed by PostgREST.
-- The exposure list is configured in Supabase API settings and is not reliably
-- available from PostgreSQL catalogs; this query only checks schema privileges.
select
  role_name,
  has_schema_privilege(role_name, 'fsm', 'USAGE') as fsm_usage,
  case when exists (select 1 from pg_namespace where nspname='store_private')
       then has_schema_privilege(role_name, 'store_private', 'USAGE')
       else false end as store_private_usage
from (values ('anon'),('authenticated'),('service_role'),('postgres')) as roles(role_name)
order by role_name;
