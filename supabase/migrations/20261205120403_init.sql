create extension if not exists vector with schema extensions;
create extension if not exists pg_cron;

-- Every table cascades from auth.users, so deleting the account deletes everything.
create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  retention_days int check (retention_days in (7, 30, 90, 365)),
  updated_at timestamptz not null default now()
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index conversations_user_idx on public.conversations (user_id, created_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 8000),
  created_at timestamptz not null default now(),
  -- a message can only join a conversation owned by the same user
  foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete cascade
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
create index messages_user_idx on public.messages (user_id, created_at);

create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('profile', 'venture', 'commitment', 'assumption', 'note')),
  content text not null check (char_length(content) between 1 and 500),
  status text not null default 'proposed' check (status in ('proposed', 'active')),
  state text,
  due_date date,
  embedding extensions.vector(1536),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (kind = 'commitment' and state in ('open', 'done', 'dropped'))
    or (kind = 'assumption' and state in ('unverified', 'verified', 'disproved'))
    or (kind not in ('commitment', 'assumption') and state is null)
  ),
  check (due_date is null or kind = 'commitment')
);
create index memories_user_idx on public.memories (user_id, status, kind);
create index memories_embedding_idx on public.memories using hnsw (embedding extensions.vector_cosine_ops);

-- On account deletion user_id is nulled, not the row: it holds counts and cost only, no content.
create table public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('chat', 'embed')),
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  mode text not null default 'full' check (mode in ('full', 'lean', 'offline')),
  flags text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index usage_user_idx on public.usage_events (user_id, created_at);
create index usage_created_idx on public.usage_events (created_at);

create table public.review_votes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  case_id text not null check (char_length(case_id) <= 100),
  winner text not null check (winner in ('baseline', 'candidate', 'tie')),
  created_at timestamptz not null default now(),
  unique (user_id, case_id)
);

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.memories enable row level security;
alter table public.usage_events enable row level security;
alter table public.review_votes enable row level security;

create policy own_profile on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_conversations on public.conversations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_messages on public.messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_memories on public.memories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_votes on public.review_votes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- read-only for users: only the server writes usage, so caps cannot be reset from the browser
create policy read_own_usage on public.usage_events for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on public.usage_events from authenticated;

-- runs as the caller, so RLS applies on top of the explicit user filter
create function public.match_memories(query_embedding extensions.vector(1536), match_count int default 5)
returns table (id uuid, kind text, content text, state text, due_date date, similarity float)
language sql stable security invoker set search_path = ''
as $$
  select m.id, m.kind, m.content, m.state, m.due_date,
         1 - (m.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.memories m
  where m.user_id = (select auth.uid()) and m.status = 'active' and m.embedding is not null
  order by m.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;
revoke execute on function public.match_memories from public, anon;

-- atomic cap check plus reservation for one coach turn; server only
create function public.begin_turn(p_user uuid, p_daily_cap int, p_per_minute int, p_budget numeric)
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
  insert into public.usage_events (user_id, kind, model, mode)
  values (p_user, 'chat', 'pending', v_mode) returning id into v_id;
  return jsonb_build_object('allowed', true, 'mode', v_mode, 'event_id', v_id,
                            'remaining', p_daily_cap - v_today - 1);
end;
$$;
revoke execute on function public.begin_turn from public, anon, authenticated;
grant execute on function public.begin_turn to service_role;

create function public.admin_usage_by_user(p_since timestamptz)
returns table (user_id uuid, email text, turns bigint, input_tokens bigint, output_tokens bigint, cost_usd numeric, last_seen timestamptz)
language sql stable security definer set search_path = ''
as $$
  select u.user_id, a.email::text,
         count(*) filter (where u.kind = 'chat'),
         coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint,
         coalesce(sum(u.cost_usd), 0), max(u.created_at)
  from public.usage_events u left join auth.users a on a.id = u.user_id
  where u.created_at >= p_since
  group by u.user_id, a.email
  order by 6 desc;
$$;
revoke execute on function public.admin_usage_by_user from public, anon, authenticated;
grant execute on function public.admin_usage_by_user to service_role;

create function public.admin_usage_by_day(p_since timestamptz)
returns table (day date, turns bigint, users bigint, cost_usd numeric, degraded bigint, flagged bigint)
language sql stable security definer set search_path = ''
as $$
  select (u.created_at at time zone 'UTC')::date,
         count(*) filter (where u.kind = 'chat'),
         count(distinct u.user_id),
         coalesce(sum(u.cost_usd), 0),
         count(*) filter (where u.mode <> 'full'),
         count(*) filter (where cardinality(u.flags) > 0)
  from public.usage_events u
  where u.created_at >= p_since
  group by 1 order by 1 desc;
$$;
revoke execute on function public.admin_usage_by_day from public, anon, authenticated;
grant execute on function public.admin_usage_by_day to service_role;

create function public.purge_expired()
returns void language sql security definer set search_path = ''
as $$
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
revoke execute on function public.purge_expired from public, anon, authenticated;
grant execute on function public.purge_expired to service_role;

select cron.schedule('kocha-purge-expired', '17 * * * *', 'select public.purge_expired()');
