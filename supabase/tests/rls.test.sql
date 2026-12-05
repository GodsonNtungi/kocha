begin;
select plan(10);

select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0, 'every public table has row level security on');

select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'anon'),
  0, 'signed-out visitors have no table access');

select ok(
  not has_function_privilege('authenticated', 'public.begin_turn(uuid,int,int,numeric,numeric)', 'execute'),
  'users cannot call the cap function directly');

select ok(
  not has_function_privilege('authenticated', 'public.begin_embed(uuid,int,int,numeric)', 'execute'),
  'users cannot call the embedding cap directly');

select ok(
  not has_function_privilege('authenticated', 'public.admin_usage_by_user(timestamptz)', 'execute'),
  'users cannot read admin usage');

select ok(
  not has_table_privilege('authenticated', 'public.usage_events', 'insert'),
  'users cannot write usage rows');

select ok(
  not has_table_privilege('authenticated', 'public.memories', 'insert')
  and not has_table_privilege('authenticated', 'public.memories', 'update'),
  'memories are written only by the server');

select ok(
  not has_table_privilege('authenticated', 'public.messages', 'insert')
  and not has_table_privilege('authenticated', 'public.conversations', 'insert'),
  'chat history is written only by the server');

select ok(
  not has_table_privilege('authenticated', 'public.review_votes', 'insert'),
  'review votes are written only by the server');

select ok(
  has_table_privilege('authenticated', 'public.memories', 'delete'),
  'users can still delete their own memories');

select * from finish();
rollback;
