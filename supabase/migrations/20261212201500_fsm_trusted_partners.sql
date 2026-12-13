-- FSM trusted partner logos and external destination links
-- Public storefront can read active partner rows; only the FSM ADMIN identity can edit them.
begin;

create table if not exists fsm.trusted_partners (
  id text primary key,
  name text not null,
  website_url text,
  sort_order integer not null default 0,
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint trusted_partners_website_url_check
    check (website_url is null or website_url ~* '^https?://')
);

grant usage on schema fsm to anon, authenticated;
grant select on fsm.trusted_partners to anon, authenticated;
grant insert, update, delete on fsm.trusted_partners to authenticated;

alter table fsm.trusted_partners enable row level security;

drop policy if exists trusted_partners_public_read on fsm.trusted_partners;
create policy trusted_partners_public_read
  on fsm.trusted_partners
  for select
  to anon, authenticated
  using (
    enabled = true
    or lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com'
  );

drop policy if exists trusted_partners_fsm_admin_write on fsm.trusted_partners;
create policy trusted_partners_fsm_admin_write
  on fsm.trusted_partners
  for all
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = '7rzbrwgt6c@privaterelay.appleid.com');

insert into fsm.trusted_partners (id, name, sort_order, enabled)
values
 ('pink-dog','PINK DOG',1,true),
 ('gold-you','GOLD YOU',2,true),
 ('trzcinica-team','TRZCINICA TEAM',3,true),
 ('yuma-team','YUMA TEAM',4,true),
 ('adm-chorzow','ADM CHORZÓW',5,true),
 ('aleksandra-photography','ALEKSANDRA PHOTOGRAPHY',6,true),
 ('migdalszyk-racing-team','MIGDALSZYK RACING TEAM',7,true),
 ('dmuchance-leszno','DMUCHAŃCE LESZNO',8,true),
 ('extreme-sports-association','STOWARZYSZENIE SPORTÓW EXTREMALNYCH',9,true),
 ('auto-serwis-gucio','AUTO SERWIS GUCIO',10,true),
 ('kenny-customs','KENNY CUSTOMS',11,true),
 ('sky-kriss-service','SKY KRISS SERVICE',12,true),
 ('mencel-racing','MENCEL RACING',13,true),
 ('mx-zaborowo','MX ZABOROWO',14,true),
 ('nell-studio','NELL STUDIO',15,true)
on conflict (id) do update
set name = excluded.name,
    sort_order = excluded.sort_order;

commit;
