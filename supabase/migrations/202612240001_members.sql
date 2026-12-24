begin;
create schema our;
revoke all on schema our from public, anon, authenticated;
create table our.profiles(id uuid primary key references auth.users, name text not null check(length(trim(name)) between 1 and 60), created timestamptz default now(), updated timestamptz default now());
create table our.rooms(id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 60), creator uuid not null references our.profiles, currency text not null check(currency in ('IDR','USD','EUR','SGD')), cycle int not null check(cycle between 1 and 31), archived boolean not null default false, created timestamptz default now());
create table our.members(room uuid references our.rooms, person uuid references our.profiles, seat int not null check(seat in (1,2)), state text not null default 'active' check(state in ('active','left','archive')), joined timestamptz default now(), primary key(room,person), unique(room,seat));
create unique index one_live on our.members(person) where state='active';
create table our.invites(room uuid primary key references our.rooms, hash bytea unique not null, issuer uuid references our.profiles, expires timestamptz not null);
create table our.attempts(person uuid primary key references auth.users, started timestamptz not null, attempts int not null);
create table public.our_revision(room uuid primary key references our.rooms, revision bigint not null default 0);
alter table public.our_revision enable row level security;
revoke all on public.our_revision from public, anon, authenticated;
grant select on public.our_revision to authenticated;
create function public.our_live(target uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from our.members where room=target and person=auth.uid() and state='active')
$$;
revoke all on function public.our_live from public,anon;
grant execute on function public.our_live to authenticated;
create policy members_only on public.our_revision for select to authenticated using (public.our_live(room));
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime') then
 alter publication supabase_realtime add table public.our_revision;
 end if;
end $$;

create function public.our_membership(action text, arg jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); r uuid; secret text; n int; candidate our.invites; w our.rooms;
begin
 if u is null then raise exception 'denied'; end if;
 if action='list' then
 return jsonb_build_object('name',(select name from our.profiles where id=u),'rooms',
 coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'archived',archived) order by archived,created desc)
 from our.rooms join our.members on room=id where person=u and state<>'left'),'[]'));
 elsif action='profile' then
 insert into our.profiles(id,name) values(u,arg->>'name') on conflict(id) do update set name=excluded.name,updated=now();
 return 'true';
 elsif action='create' then
 insert into our.rooms(name,creator,currency,cycle) values(arg->>'name',u,arg->>'currency',(arg->>'cycle')::int) returning id into r;
 insert into our.members(room,person,seat) values(r,u,1);
 insert into public.our_revision(room) values(r);
 return to_jsonb(r);
 elsif action in ('preview','accept') then
 insert into our.attempts values(u,now(),1) on conflict(person) do update set
 attempts=case when our.attempts.started < now()-interval '10 minutes' then 1 else our.attempts.attempts+1 end,
 started=case when our.attempts.started < now()-interval '10 minutes' then now() else our.attempts.started end returning attempts into n;
 if n>12 then return '{"error":"Wait ten minutes before trying again."}'; end if;
 select * into candidate from our.invites where hash=sha256(convert_to(lower(trim(arg->>'code')),'UTF8'));
 select * into w from our.rooms where id=candidate.room for update;
 if w.id is null or w.archived or candidate.issuer=u or not exists(select from our.invites where room=w.id and hash=candidate.hash and expires>clock_timestamp())
 or exists(select from our.members where (person=u and state='active') or (room=w.id and seat=2)) then
 return '{"error":"Invalid, expired, used or unavailable invitation."}'; end if;
 if action='preview' then return jsonb_build_object('id',w.id,'name',w.name,'currency',w.currency); end if;
 if w.id is distinct from (arg->>'room')::uuid then return '{"error":"Preview again."}'; end if;
 insert into our.members(room,person,seat) values(w.id,u,2);
 delete from our.invites where room=w.id;
 update public.our_revision set revision=revision+1 where room=w.id;
 return to_jsonb(w.id);
 end if;
 r:=(arg->>'room')::uuid;
 select * into w from our.rooms where id=r for update;
 if not public.our_live(r) or w.archived then raise exception 'denied'; end if;
 if action='invite' and not exists(select from our.members where room=r and seat=2) then
 secret:=replace(gen_random_uuid()::text,'-','');
 insert into our.invites values(r,sha256(convert_to(secret,'UTF8')),u,now()+interval '24 hours')
 on conflict(room) do update set hash=excluded.hash,expires=excluded.expires;
 return to_jsonb(secret);
 elsif action='cancel' then delete from our.invites where room=r;
 elsif action='leave' then
 delete from our.invites where room=r;
 update our.rooms set archived=true where id=r;
 update our.members set state=case when person=u then 'left' else 'archive' end where room=r;
 update public.our_revision set revision=revision+1 where room=r;
 else raise exception 'denied'; end if;
 return 'true';
end $$;
revoke all on function public.our_membership from public,anon;
grant execute on function public.our_membership to authenticated;
alter table our.rooms enable row level security;
alter table our.members enable row level security;
alter table our.invites enable row level security;
alter table our.attempts enable row level security;
alter table our.profiles enable row level security;
commit;
