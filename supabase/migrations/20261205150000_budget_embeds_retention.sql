-- Embedding calls also stop when the global daily budget is spent.
drop function public.begin_embed(uuid, int, int);
create function public.begin_embed(p_user uuid, p_per_minute int, p_daily_cap int, p_budget numeric)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_today int;
  v_minute int;
  v_spend numeric;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 1));
  select count(*) filter (where created_at >= date_trunc('day', now(), 'UTC')),
         count(*) filter (where created_at >= now() - interval '1 minute')
    into v_today, v_minute
    from public.usage_events
   where user_id = p_user and kind = 'embed' and created_at >= now() - interval '1 day';
  if v_minute >= p_per_minute or v_today >= p_daily_cap then
    return null;
  end if;
  select coalesce(sum(cost_usd), 0) into v_spend
    from public.usage_events where created_at >= date_trunc('day', now(), 'UTC');
  if v_spend >= p_budget then
    return null;
  end if;
  insert into public.usage_events (user_id, kind, model) values (p_user, 'embed', 'pending') returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.begin_embed from public, anon, authenticated;
grant execute on function public.begin_embed to service_role;

-- Retention counts from the last change: memories by updated_at, messages by created_at (never edited).
create or replace function public.purge_expired()
returns void language sql security definer set search_path = ''
as $$
  delete from public.memories where status = 'proposed' and created_at < now() - interval '7 days';
  delete from public.memories m using public.profiles p
   where p.user_id = m.user_id and p.retention_days is not null
     and m.updated_at < now() - make_interval(days => p.retention_days);
  delete from public.messages m using public.profiles p
   where p.user_id = m.user_id and p.retention_days is not null
     and m.created_at < now() - make_interval(days => p.retention_days);
  delete from public.conversations c using public.profiles p
   where p.user_id = c.user_id and p.retention_days is not null
     and c.created_at < now() - make_interval(days => p.retention_days)
     and not exists (select 1 from public.messages x where x.conversation_id = c.id);
$$;
