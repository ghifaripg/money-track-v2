begin;
create table our.items(
 room uuid not null, id uuid not null, kind text not null check(kind in ('Wallet','Expense','Income','Contribution','Transfer','Increase','Decrease','Settlement','Reimbursement','Goal','Reserve','Release','Budget','Plan','Subscription','Estimate','Link')),
 creator uuid not null, actor uuid not null, version int not null default 1,
 body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<=12000),
 deleted boolean not null default false, created timestamptz default now(), updated timestamptz default now(),
 primary key(room,id),foreign key(room,creator) references our.members(room,person),foreign key(room,actor) references our.members(room,person));
create unique index one_projection on our.items(room,creator,(body->>'ref')) where kind='Link' and not deleted;
create unique index one_charge on our.items(room,(body->>'subscription'),(body->>'date')) where kind='Expense' and body ? 'subscription';
create table our.receipts(room uuid, actor uuid, op uuid,primary key(room,actor,op),foreign key(room,actor) references our.members(room,person));
create table our.activity(room uuid, actor uuid, item uuid, action text, kind text, at timestamptz default now(), foreign key(room,item) references our.items,foreign key(room,actor) references our.members(room,person));
create index feed on our.activity(room,at desc);
create table our.prices(room uuid,item uuid,amount bigint,at timestamptz default now(),foreign key(room,item) references our.items);
alter table our.items enable row level security;
alter table our.receipts enable row level security;
alter table our.activity enable row level security;
alter table our.prices enable row level security;

create view our.ledger as select room,id,kind,body b,creator,
 (body->>'amount')::bigint amount,(body->>'date')::date as day,(body->>'payer')::uuid payer,
 (body->>'share')::bigint share,(body->>'wallet')::uuid wallet,(body->>'destination')::uuid dest,
 (body->>'goal')::uuid goal,(body->>'plan')::uuid plan,(body->>'expense')::uuid expense,(body->>'subscription')::uuid sub
 from our.items where not deleted and kind<>'Link';

create function our.check_book(r uuid) returns void language plpgsql set search_path='' as $$
declare x our.ledger; first_user uuid; funds numeric; reserved numeric; capacity numeric;
begin
 select person into first_user from our.members where room=r and seat=1;
 if (select sum(abs(amount::numeric)) from our.ledger where room=r)>9007199254740991 then raise exception 'range'; end if;
 for x in select * from our.ledger where room=r loop
 if x.amount is null or x.amount<0 or (x.kind<>'Wallet' and x.amount=0)
 or x.day is null or x.day not between date '1000-01-01' and date '9998-12-31'
 or (x.kind not in ('Goal','Plan','Subscription','Budget','Estimate') and x.day>(now() at time zone 'Asia/Jakarta')::date)
 or not exists(select from our.members where room=r and person=x.payer)
 or (x.kind in ('Income','Contribution','Transfer','Increase','Decrease','Goal') and x.wallet is null)
 or (x.kind not in ('Expense','Subscription','Income','Contribution','Transfer','Increase','Decrease','Goal') and x.wallet is not null)
 or (x.wallet is not null and not exists(select from our.ledger where room=r and id=x.wallet and kind='Wallet' and day<=x.day))
 or (x.kind='Transfer')<>(x.dest is not null)
 or (x.dest is not null and (x.dest=x.wallet or not exists(select from our.ledger where room=r and id=x.dest and kind='Wallet' and day<=x.day)))
 or (x.kind in ('Reserve','Release') and x.goal is null)
 or (x.goal is not null and (x.kind not in ('Reserve','Release','Plan') or not exists(select from our.ledger where room=r and id=x.goal and kind='Goal')))
 or (x.kind='Estimate' and x.plan is null)
 or (x.plan is not null and (x.kind not in ('Budget','Expense','Estimate') or not exists(select from our.ledger where room=r and id=x.plan and kind='Plan')))
 or (x.kind in ('Expense','Subscription') and (x.share is null or x.share not between 0 and x.amount or (select count(*) from our.members where room=r)<>2))
 or (x.kind in ('Reimbursement','Settlement'))<>(x.expense is not null)
 or (x.expense is not null and not exists(select from our.ledger where room=r and id=x.expense and kind='Expense' and wallet is null and payer<>x.payer and day<=x.day))
 or (x.sub is not null and (x.kind<>'Expense' or not exists(select from our.ledger where room=r and id=x.sub and kind='Subscription')))
 or (x.kind='Subscription' and (coalesce(x.b->>'frequency','') not in ('Monthly','Yearly') or coalesce(x.b->>'mode','') not in ('Manual','Automatic')))
 or (x.kind='Budget' and (x.b->>'end' is null or (x.b->>'end')::date<x.day))
 then raise exception 'invalid record or reference'; end if;

 if x.kind='Expense' and (select sum(amount) from our.ledger where room=r and expense=x.id)>
 (case when x.payer=first_user then x.amount-x.share else x.share end) then raise exception 'overpayment'; end if;
 if x.kind='Goal' then
 select coalesce(sum(case when kind='Reserve' then amount else -amount end),0) into capacity from our.ledger where room=r and goal=x.id and kind in ('Reserve','Release');
 if capacity not between 0 and x.amount or exists(select from our.ledger where room=r and goal=x.id and kind in ('Reserve','Release') group by payer having sum(case when kind='Reserve' then amount else -amount end)<0)
 or exists(select from our.ledger a join our.ledger w on w.room=r and w.id=x.wallet where a.room=r and a.goal=x.id and a.kind in ('Reserve','Release') and a.day<w.day)
 then raise exception 'allocation'; end if;
 end if;
 if x.kind='Wallet' then
 select x.amount+coalesce(sum(case when dest=x.id or kind in ('Increase','Contribution','Income') then amount else -amount end),0)
 into funds from our.ledger where room=r and (wallet=x.id or dest=x.id) and kind not in ('Goal','Subscription');
 select coalesce(sum(case when kind='Reserve' then amount else -amount end),0) into reserved from our.ledger where room=r and kind in ('Reserve','Release') and goal in(select id from our.ledger where room=r and kind='Goal' and wallet=x.id);
 if funds<reserved then raise exception 'insufficient available funds'; end if;
 end if;
 end loop;
end $$;

create function public.our_snapshot(target uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a boolean;
begin
 select archived into a from our.rooms join our.members on room=id where room=target and person=auth.uid() and state<>'left';
 if a is null then raise exception 'denied'; end if;
 return jsonb_build_object('room',(select to_jsonb(w) from our.rooms w where id=target),
 'members',(select jsonb_agg(jsonb_build_object('id',id,'name',name) order by seat) from our.members join our.profiles on id=person where room=target),
 'items',coalesce((select jsonb_agg(to_jsonb(i)-'room' order by created) from our.items i where room=target and not deleted and (kind<>'Link' or (not a and (creator=auth.uid() or (body->>'access') in ('View','Edit'))))),'[]'),
 'activity',coalesce((select jsonb_agg(to_jsonb(l) order by at desc) from our.activity l where room=target),'[]'),
 'prices',coalesce((select jsonb_agg(to_jsonb(p) order by at desc) from our.prices p where room=target),'[]'));
end $$;

create function public.our_write(target uuid, change jsonb) returns text language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); k text:=change->>'kind'; eid uuid:=(change->>'id')::uuid; opid uuid:=(change->>'op')::uuid;
 v int:=(change->>'version')::int; del boolean:=coalesce((change->>'remove')::boolean,false);
 b jsonb:=change->'body'; oldrow our.items; s our.ledger; cur text;
begin
 select currency into cur from our.rooms where id=target and not archived for update;
 if cur is null or not public.our_live(target) or u is distinct from (change->>'actor')::uuid then raise exception 'denied'; end if;
 if exists(select from our.receipts where room=target and actor=u and op=opid) then return 'saved'; end if;
 select * into oldrow from our.items where room=target and id=eid;
 if oldrow.deleted or v is distinct from coalesce(oldrow.version,0) or (v=0 and del) then return 'conflict'; end if;
 if v>0 and k is distinct from oldrow.kind then raise exception 'immutable type'; end if;
 if del then b:=oldrow.body; end if;
 if k='Link' then
 if (select count(*) from our.members where room=target and state='active')<>2 then raise exception 'partner required'; end if;
 if v>0 and oldrow.creator<>u and (del or oldrow.body->>'access'<>'Edit' or b->>'access' is distinct from 'Edit' or b->>'resource' is distinct from oldrow.body->>'resource' or b->>'ref' is distinct from oldrow.body->>'ref') then raise exception 'denied'; end if;
 if coalesce(b->>'access','') not in ('View','Edit','Private') or coalesce(b->>'resource','') not in ('Balance','Transaction','Recurring') or (b->>'resource'='Balance' and b->>'access'='Edit')
 or b-array['access','resource','ref','name','amount','date','currency']<>'{}' or coalesce(b->>'currency','') not in ('IDR','USD','EUR','SGD') or (b->>'ref')::uuid is null then raise exception 'projection'; end if;
 else
 if b-array['amount','name','date','payer','wallet','destination','expense','goal','plan','subscription','category','share','notes','time','frequency','mode','end','archived','icon','color','checklist','trial','reminder','style']<>'{}'
 or jsonb_typeof(b->'payer') is distinct from 'string' or (b ? 'share' and (jsonb_typeof(b->'share') is distinct from 'number' or (b->>'share') !~ '^[0-9]+$'))
 then raise exception 'invalid'; end if;
 if k in ('Contribution','Settlement','Reimbursement') and (v>0 or (b->>'payer')::uuid<>u) then raise exception 'fixed movement'; end if;
 if v>0 and (oldrow.body ? 'subscription' or (k='Expense' and exists(select from our.ledger where room=target and expense=eid))) then raise exception 'posted with dependencies'; end if;
 if b ? 'subscription' and not del then
 select * into s from our.ledger where room=target and id=(change->'body'->>'subscription')::uuid and kind='Subscription';
 if v<>0 or s.id is null or (s.b->>'archived')::boolean or s.amount is distinct from (b->>'amount')::bigint or s.share is distinct from (b->>'share')::bigint or s.payer is distinct from (b->>'payer')::uuid or s.wallet is distinct from (b->>'wallet')::uuid
 or (b->>'date')::date<s.day or (b->>'date')::date<>(s.day+make_interval(months=>((extract(year from (b->>'date')::date)-extract(year from s.day))*12+extract(month from (b->>'date')::date)-extract(month from s.day))::int))::date
 or (s.b->>'frequency'='Yearly' and extract(month from (b->>'date')::date)<>extract(month from s.day)) then raise exception 'occurrence'; end if;
 if exists(select from our.items where room=target and kind='Expense' and body->>'subscription'=b->>'subscription' and body->>'date'=b->>'date') then return 'duplicate'; end if;
 end if;
 if k='Subscription' and v>0 and (b->>'date'<>oldrow.body->>'date' or b->>'frequency'<>oldrow.body->>'frequency') then raise exception 'fixed schedule'; end if;
 end if;
 if (b ? 'color' and (b->>'color') !~ '^#[A-Fa-f0-9]{6}$')
 or (b ? 'frequency' and b->>'frequency' not in ('Monthly','Yearly'))
 or (b ? 'mode' and b->>'mode' not in ('Automatic','Manual'))
 or (b ? 'reminder' and ((b->>'reminder') !~ '^[0-9]{1,3}$' or (b->>'reminder')::int>365))
 or (b ? 'time' and (b->>'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
 or (b ? 'share' and ((b->>'share')::numeric>(b->>'amount')::numeric or k not in ('Goal','Subscription','Expense')))
 or exists(select from jsonb_each_text(b) t where t.key in ('trial','date','end') and
 (t.value not between '1000-01-01' and '9998-12-31' or t.value is distinct from to_char(t.value::date,'YYYY-MM-DD')))
 or (b ? 'trial' and b->>'trial'>b->>'date')
 or (k='Link' and (b->>'ref')::uuid::text<>b->>'ref')
 then raise exception 'invalid options'; end if;
 if jsonb_typeof(b->'amount') is distinct from 'number' or (b->>'amount') !~ '^-?[0-9]+$' or abs((b->>'amount')::numeric)>9007199254740991
 or jsonb_typeof(b->'name') is distinct from 'string' or length(trim(b->>'name')) not between 1 and 80
 or (b->>'date') is distinct from to_char((b->>'date')::date,'YYYY-MM-DD') or b->>'date' is null
 or exists(select from jsonb_each(b) f where f.key not in ('amount','share','archived') and jsonb_typeof(f.value)<>'string')
 or (b ? 'archived' and jsonb_typeof(b->'archived')<>'boolean')
 or exists(select from jsonb_each_text(b) f where f.key in ('payer','expense','wallet','destination','subscription','plan','goal') and f.value<>((f.value)::uuid)::text)
 then raise exception 'invalid fields'; end if;
 if v=0 then insert into our.items(room,id,kind,creator,actor,body) values(target,eid,k,u,u,b);
 else update our.items set body=b, actor=u, version=version+1, deleted=del,updated=now() where room=target and id=eid;
 end if;
 if k<>'Link' then
 perform our.check_book(target);
 insert into our.activity values(target,u,eid,case when del then 'deleted' when v=0 then 'added' else 'edited' end,k,now());
 if k='Subscription' and b->>'amount' is distinct from oldrow.body->>'amount' then insert into our.prices values(target,eid,(b->>'amount')::bigint,now()); end if;
 end if;
 insert into our.receipts values(target,u,opid);
 update public.our_revision set revision=revision+1 where room=target;
 return 'saved';
end $$;
revoke all on function public.our_snapshot,public.our_write from public,anon;
grant execute on function public.our_snapshot,public.our_write to authenticated;
commit;
