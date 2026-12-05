-- Guest sessions use Supabase anonymous sign-in. Same RLS as everyone; data is removed after 24 hours.

-- Tunable limits without a migration. Server only: RLS on, no policies.
create table public.app_limits (key text primary key, value int not null);
alter table public.app_limits enable row level security;
revoke all on public.app_limits from anon, authenticated;
insert into public.app_limits values ('guest_signups_per_hour', 30);

-- Global limit on new guest sessions per hour, enforced in the database so it also covers direct API calls.
create function public.limit_guest_signups()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.is_anonymous and (
    select count(*) from auth.users where is_anonymous and created_at > now() - interval '1 hour'
  ) >= coalesce((select value from public.app_limits where key = 'guest_signups_per_hour'), 30) then
    raise exception 'guest sign-ups are paused, try again later';
  end if;
  return new;
end;
$$;

create trigger limit_guest_signups
  before insert on auth.users
  for each row execute function public.limit_guest_signups();

-- Guests that have not added an email are deleted 24 hours after they started. Everything cascades.
create or replace function public.purge_expired()
returns void language sql security definer set search_path = ''
as $$
  delete from auth.users where is_anonymous and created_at < now() - interval '24 hours';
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
