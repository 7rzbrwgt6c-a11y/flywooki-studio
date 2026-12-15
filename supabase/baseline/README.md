# FSM production schema baseline

This folder is reserved for a reviewed, schema-only export of the existing FSM production schema.

## Capture (read-only)

Run from the repository root on branch `fsm-client/backend-stage-1` after linking the local Supabase CLI project:

```powershell
supabase db dump --remote --schema fsm -f supabase/baseline/fsm_schema_2026-12-15.sql
```

Use `--remote` with Supabase CLI v3 to explicitly target the linked hosted project; database commands target the local stack by default. The older `--linked` flag is deprecated in v3 and removed in v4. Confirm the printed `Target:` line identifies project `cgjmsdoeiohzefucxrev`. `db dump` runs `pg_dump` in a container, so Docker Desktop must be running. The command exports schema DDL, not table rows, and does not update remote migration history. It excludes Supabase-managed schemas such as `auth` and `storage`; Storage bucket metadata and RLS policies are separately captured by `supabase/verification/capture_fsm_baseline.sql`.

Review the dump before committing it. Do not commit credentials, customer data, Storage objects, JWTs, API keys, or database connection strings.

Do not run `supabase db pull`, `supabase migration repair`, or `supabase db push` against production as part of this baseline capture. The production project currently has no migration history table; changing that state requires separate review and explicit approval.

See [the full baseline procedure](../../docs/FSM_CLIENT_STAGE_1_BASELINE_CAPTURE.md).
