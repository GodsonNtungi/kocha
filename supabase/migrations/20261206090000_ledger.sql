-- Ledger: guesses can be under test, promises keep a kept/missed history, and each founder picks a review day.

alter table public.memories drop constraint memories_check;
alter table public.memories add constraint memories_state_check check (
  (kind = 'commitment' and state in ('open', 'done', 'dropped'))
  or (kind = 'assumption' and state in ('unverified', 'testing', 'verified', 'disproved'))
  or (kind not in ('commitment', 'assumption') and state is null)
);
-- for an assumption, due_date is the day its test should have a verdict
alter table public.memories drop constraint memories_check1;
alter table public.memories add constraint memories_due_check check (due_date is null or kind in ('commitment', 'assumption'));

alter table public.memories
  add column test_plan text check (char_length(test_plan) between 1 and 500),
  add column closed_at timestamptz,
  add constraint memories_test_plan_kind_check check (test_plan is null or kind = 'assumption'),
  add constraint memories_id_user_key unique (id, user_id);

-- closed_at follows state, so the kept/missed record cannot drift from it
create function public.set_closed_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.state in ('done', 'dropped', 'verified', 'disproved') then
    if tg_op = 'INSERT' or old.state is distinct from new.state then
      new.closed_at := now();
    end if;
  else
    new.closed_at := null;
  end if;
  return new;
end;
$$;
create trigger memories_closed_at before insert or update of state on public.memories
  for each row execute function public.set_closed_at();

-- Evidence, state changes and review answers for one memory. Deleted with the memory or the account.
create table public.memory_events (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('evidence', 'state', 'review')),
  stance text check (stance in ('for', 'against')),
  note text check (char_length(note) between 1 and 500),
  from_state text,
  to_state text,
  verdict text check (verdict in ('kept', 'partly', 'missed')),
  reason text check (reason in ('no_time', 'awkward', 'not_important', 'other')),
  created_at timestamptz not null default now(),
  -- an event can only point at a memory owned by the same user
  foreign key (memory_id, user_id) references public.memories (id, user_id) on delete cascade,
  check (type <> 'evidence' or (stance is not null and note is not null)),
  check (type <> 'state' or to_state is not null),
  check (type <> 'review' or verdict is not null)
);
create index memory_events_memory_idx on public.memory_events (memory_id, created_at);
create index memory_events_user_idx on public.memory_events (user_id, created_at);

alter table public.memory_events enable row level security;
create policy read_own_events on public.memory_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy delete_own_events on public.memory_events for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.memory_events from anon;
revoke insert, update on public.memory_events from authenticated;

-- 0 is Sunday, as in JavaScript's getUTCDay
alter table public.profiles add column review_day smallint not null default 0 check (review_day between 0 and 6);

-- Same rules as before, plus events older than the retention window.
create or replace function public.purge_expired()
returns void language sql security definer set search_path = ''
as $$
  delete from auth.users where is_anonymous and created_at < now() - interval '24 hours';
  delete from public.memories where status = 'proposed' and created_at < now() - interval '7 days';
  delete from public.memories m using public.profiles p
   where p.user_id = m.user_id and p.retention_days is not null
     and m.updated_at < now() - make_interval(days => p.retention_days);
  delete from public.memory_events e using public.profiles p
   where p.user_id = e.user_id and p.retention_days is not null
     and e.created_at < now() - make_interval(days => p.retention_days);
  delete from public.messages m using public.profiles p
   where p.user_id = m.user_id and p.retention_days is not null
     and m.created_at < now() - make_interval(days => p.retention_days);
  delete from public.conversations c using public.profiles p
   where p.user_id = c.user_id and p.retention_days is not null
     and c.created_at < now() - make_interval(days => p.retention_days)
     and not exists (select 1 from public.messages x where x.conversation_id = c.id);
$$;
