begin;
select plan(14);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000d1', 'ledger-a@kocha.test', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000d2', 'ledger-b@kocha.test', 'authenticated', 'authenticated');
insert into public.memories (id, user_id, kind, content, status, state) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d1', 'commitment', 'Call 10 barbers', 'active', 'open'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d1', 'assumption', 'Barbers will pay', 'active', 'unverified');

select ok(
  not has_table_privilege('authenticated', 'public.memory_events', 'insert')
  and not has_table_privilege('authenticated', 'public.memory_events', 'update'),
  'events are written only by the server');
select ok(has_table_privilege('authenticated', 'public.memory_events', 'delete'), 'users can delete their own events');

select lives_ok(
  $$update public.memories set state = 'testing', test_plan = 'Fewer than 3 of 10 pay a deposit', due_date = '2026-12-12'
    where id = '00000000-0000-4000-8000-0000000000e2'$$,
  'an assumption can be under test with a plan and a verdict date');
select throws_like(
  $$update public.memories set test_plan = 'x' where id = '00000000-0000-4000-8000-0000000000e1'$$,
  '%memories_test_plan_kind_check%', 'only assumptions carry a test plan');
select throws_like(
  $$insert into public.memories (user_id, kind, content, due_date) values ('00000000-0000-4000-8000-0000000000d1', 'note', 'x', '2026-12-12')$$,
  '%memories_due_check%', 'notes have no due date');

select is((select closed_at from public.memories where id = '00000000-0000-4000-8000-0000000000e1'), null, 'an open promise is not closed');
update public.memories set state = 'done' where id = '00000000-0000-4000-8000-0000000000e1';
select isnt((select closed_at from public.memories where id = '00000000-0000-4000-8000-0000000000e1'), null, 'keeping a promise stamps closed_at');
update public.memories set state = 'open' where id = '00000000-0000-4000-8000-0000000000e1';
select is((select closed_at from public.memories where id = '00000000-0000-4000-8000-0000000000e1'), null, 'reopening clears it');

select throws_like(
  $$insert into public.memory_events (memory_id, user_id, type, stance, note)
    values ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d2', 'evidence', 'for', 'planted')$$,
  '%memory_events_memory_id_user_id_fkey%', 'an event cannot point at another user''s memory');
select throws_like(
  $$insert into public.memory_events (memory_id, user_id, type, stance)
    values ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d1', 'evidence', 'for')$$,
  '%memory_events_check%', 'evidence needs a note');

insert into public.memory_events (memory_id, user_id, type, stance, note) values
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d1', 'evidence', 'for', 'Juma paid a deposit');
insert into public.memory_events (memory_id, user_id, type, stance, note, created_at) values
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d1', 'evidence', 'against', 'old', now() - interval '40 days');
insert into public.profiles (user_id, retention_days) values ('00000000-0000-4000-8000-0000000000d1', 30);
select public.purge_expired();
select is((select array_agg(note) from public.memory_events where user_id = '00000000-0000-4000-8000-0000000000d1'),
  array['Juma paid a deposit'], 'retention removes events older than the window');

select is((select review_day from public.profiles where user_id = '00000000-0000-4000-8000-0000000000d1'), 0::smallint, 'review day defaults to Sunday');
select throws_like(
  $$update public.profiles set review_day = 7 where user_id = '00000000-0000-4000-8000-0000000000d1'$$,
  '%profiles_review_day_check%', 'review day is 0 to 6');

delete from public.memories where id = '00000000-0000-4000-8000-0000000000e2';
select is((select count(*)::int from public.memory_events where memory_id = '00000000-0000-4000-8000-0000000000e2'), 0,
  'events go with their memory');

select * from finish();
rollback;
