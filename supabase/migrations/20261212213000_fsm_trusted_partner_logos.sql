-- FSM trusted partner logos: uploads from FSM ADMIN and public storefront display
begin;

alter table fsm.trusted_partners
  add column if not exists logo_path text;

comment on column fsm.trusted_partners.logo_path is
  'Object path in the public fsm-partner-logos Supabase Storage bucket.';

create index if not exists trusted_partners_sort_order_idx
  on fsm.trusted_partners (sort_order);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fsm-partner-logos',
  'fsm-partner-logos',
  true,
  2097152,
  array['image/png','image/jpeg','image/webp']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

grant select on storage.objects to anon, authenticated;
grant insert, update, delete on storage.objects to authenticated;

drop policy if exists fsm_partner_logos_public_read on storage.objects;
create policy fsm_partner_logos_public_read
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'fsm-partner-logos');

drop policy if exists fsm_partner_logos_admin_manage on storage.objects;
create policy fsm_partner_logos_admin_manage
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'fsm-partner-logos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com'
  )
  with check (
    bucket_id = 'fsm-partner-logos'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com'
  );

commit;
