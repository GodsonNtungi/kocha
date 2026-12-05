-- Founder content is written only by server routes (which clean and filter it). Browsers may read and delete their own rows.
revoke insert, update on public.conversations, public.messages, public.memories, public.review_votes from authenticated;

drop policy own_votes on public.review_votes;
create policy read_own_votes on public.review_votes for select to authenticated
  using (user_id = (select auth.uid()));

-- Reserve an estimated cost per turn so concurrent turns count against the budget before they finish.
drop function public.begin_turn(uuid, int, int, numeric);
create function public.begin_turn(p_user uuid, p_daily_cap int, p_per_minute int, p_budget numeric, p_reserve numeric default 0.005)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_today int;
  v_minute int;
  v_spend numeric;
  v_mode text;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select count(*) filter (where created_at >= date_trunc('day', now(), 'UTC')),
         count(*) filter (where created_at >= now() - interval '1 minute')
    into v_today, v_minute
    from public.usage_events
   where user_id = p_user and kind = 'chat' and created_at >= now() - interval '1 day';
  if v_minute >= p_per_minute then
    return jsonb_build_object('allowed', false, 'reason', 'rate');
  end if;
  if v_today >= p_daily_cap then
    return jsonb_build_object('allowed', false, 'reason', 'daily');
  end if;
  select coalesce(sum(cost_usd), 0) into v_spend
    from public.usage_events where created_at >= date_trunc('day', now(), 'UTC');
  v_mode := case when v_spend >= p_budget then 'offline'
                 when v_spend >= p_budget * 0.8 then 'lean'
                 else 'full' end;
  insert into public.usage_events (user_id, kind, model, mode, cost_usd)
  values (p_user, 'chat', 'pending', v_mode, case when v_mode = 'offline' then 0 else p_reserve end)
  returning id into v_id;
  return jsonb_build_object('allowed', true, 'mode', v_mode, 'event_id', v_id,
                            'remaining', p_daily_cap - v_today - 1);
end;
$$;
revoke execute on function public.begin_turn from public, anon, authenticated;
grant execute on function public.begin_turn to service_role;

-- Caps embedding calls (memory approvals and edits) per user; reserves the usage row.
create function public.begin_embed(p_user uuid, p_per_minute int, p_daily_cap int)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_today int;
  v_minute int;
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
  insert into public.usage_events (user_id, kind, model) values (p_user, 'embed', 'pending') returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.begin_embed from public, anon, authenticated;
grant execute on function public.begin_embed to service_role;

-- Unapproved proposals are dropped after 7 days, whatever the retention setting.
create or replace function public.purge_expired()
returns void language sql security definer set search_path = ''
as $$
  delete from public.memories where status = 'proposed' and created_at < now() - interval '7 days';
  delete from public.memories m using public.profiles p
   where p.user_id = m.user_id and p.retention_days is not null
     and m.created_at < now() - make_interval(days => p.retention_days);
  delete from public.messages m using public.profiles p
   where p.user_id = m.user_id and p.retention_days is not null
     and m.created_at < now() - make_interval(days => p.retention_days);
  delete from public.conversations c using public.profiles p
   where p.user_id = c.user_id and p.retention_days is not null
     and c.created_at < now() - make_interval(days => p.retention_days)
     and not exists (select 1 from public.messages x where x.conversation_id = c.id);
$$;
