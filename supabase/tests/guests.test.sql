begin;
select plan(5);

insert into auth.users (id, email, aud, role, is_anonymous, created_at) values
  ('00000000-0000-4000-8000-0000000000c1', null, 'authenticated', 'authenticated', true, now() - interval '25 hours'),
  ('00000000-0000-4000-8000-0000000000c2', null, 'authenticated', 'authenticated', true, now() - interval '1 hour' + interval '1 minute'),
  ('00000000-0000-4000-8000-0000000000c3', 'old-member@kocha.test', 'authenticated', 'authenticated', false, now() - interval '30 days');
insert into public.memories (user_id, kind, content, status)
values ('00000000-0000-4000-8000-0000000000c1', 'note', 'guest note', 'active');

select public.purge_expired();

select is((select count(*)::int from auth.users where id = '00000000-0000-4000-8000-0000000000c1'), 0,
  'guests older than 24 hours are deleted');
select is((select count(*)::int from public.memories where user_id = '00000000-0000-4000-8000-0000000000c1'), 0,
  'their data goes with them');
select is((select count(*)::int from auth.users where id in ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000c3')), 2,
  'recent guests and email accounts stay');

-- set the limit to the number already used this hour, so the next guest is refused
update public.app_limits set value = (
  select count(*) from auth.users where is_anonymous and created_at > now() - interval '1 hour'
) where key = 'guest_signups_per_hour';
select throws_like(
  $$insert into auth.users (id, aud, role, is_anonymous) values ('00000000-0000-4000-8000-0000000000c4', 'authenticated', 'authenticated', true)$$,
  '%guest sign-ups are paused%', 'new guests are refused once the hourly limit is reached');

select ok(not has_table_privilege('authenticated', 'public.app_limits', 'select'), 'users cannot read or change limits');

select * from finish();
rollback;
