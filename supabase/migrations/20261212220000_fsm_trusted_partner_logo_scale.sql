-- Persist the logo's display scale selected in FSM ADMIN.
begin;
alter table fsm.trusted_partners
  add column if not exists logo_scale smallint not null default 100;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'trusted_partners_logo_scale_check'
      and conrelid = 'fsm.trusted_partners'::regclass
  ) then
    alter table fsm.trusted_partners
      add constraint trusted_partners_logo_scale_check
      check (logo_scale between 65 and 130);
  end if;
end $$;
comment on column fsm.trusted_partners.logo_scale is
  'Logo scale percentage inside the glass hexagon, from 65 to 130; object-fit remains contain.';
commit;
