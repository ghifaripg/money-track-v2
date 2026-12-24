begin;
-- A backup selects server tombstones. Never trust imported payloads or permissions.
create function public.our_recover(target uuid, records jsonb, apply_changes boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; u uuid:=auth.uid();
begin
 perform 1 from our.rooms where id=target and not archived for update;
 if not found or not public.our_live(target) then raise exception 'denied'; end if;
 if jsonb_typeof(records) is distinct from 'array' or jsonb_array_length(records)>10000 then raise exception 'invalid backup'; end if;
 select coalesce(jsonb_agg(to_jsonb(i)-'room' order by created),'[]') into result
 from our.items i where room=target and deleted and kind<>'Link'
 and exists(select from jsonb_to_recordset(records) as e(id uuid,version int) where e.id=i.id and e.version+1=i.version);
 if apply_changes then
 if jsonb_array_length(result)<>jsonb_array_length(records) then raise exception 'review again'; end if;
 with restored as (
 update our.items i set deleted=false, version=version+1, actor=u, updated=now()
 where room=target and id in(select e.id from jsonb_to_recordset(result) as e(id uuid))
 returning id,kind)
 insert into our.activity select target,u,id,'restored',kind,now() from restored;
 perform our.check_book(target);
 update public.our_revision set revision=revision+1 where room=target;
 end if;
 return result;
end $$;
revoke all on function public.our_recover from public,anon;
grant execute on function public.our_recover to authenticated;
commit;
