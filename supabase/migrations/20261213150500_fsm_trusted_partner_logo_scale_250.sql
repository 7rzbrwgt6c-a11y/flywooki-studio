-- Ensure trusted partner logo scale is persisted and allow 65%-250% zoom.
-- Safe whether the original logo_scale migration has been run or not.
begin;

alter table fsm.trusted_partners
  add column if not exists logo_scale smallint not null default 100;

alter table fsm.trusted_partners
  drop constraint if exists trusted_partners_logo_scale_check;

alter table fsm.trusted_partners
  add constraint trusted_partners_logo_scale_check
  check (logo_scale between 65 and 250);

comment on column fsm.trusted_partners.logo_scale is
  'Logo scale percentage inside the glass hexagon, from 65 to 250; object-fit remains contain.';

commit;
