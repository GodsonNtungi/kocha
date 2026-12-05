-- Repeatable read gives this test its own snapshot, so other test runs writing usage at the same time cannot change the numbers.
begin isolation level repeatable read;
select plan(5);

insert into auth.users (id, email, aud, role)
values ('00000000-0000-4000-8000-0000000000b1', 'budget-test@kocha.test', 'authenticated', 'authenticated');

create temp table spend on commit drop as
select coalesce(sum(cost_usd), 0) as before
  from public.usage_events where created_at >= date_trunc('day', now(), 'UTC');

create temp table first_turn on commit drop as
select public.begin_turn('00000000-0000-4000-8000-0000000000b1', 10, 10, (select before from spend) + 1000) as r;

select is((select r->>'mode' from first_turn), 'full', 'a turn under budget runs in full mode');

select is(
  (select cost_usd from public.usage_events where id = (select (r->>'event_id')::bigint from first_turn)),
  0.005::numeric, 'a pending turn reserves its estimated cost');

select is(
  (select coalesce(sum(cost_usd), 0) from public.usage_events where created_at >= date_trunc('day', now(), 'UTC')),
  (select before + 0.005 from spend), 'the reservation counts in today''s spend');

select is(
  public.begin_turn('00000000-0000-4000-8000-0000000000b1', 10, 10, (select before + 0.005 from spend))->>'mode',
  'offline', 'a budget used up by reservations pauses the next turn');

select is(
  public.begin_embed('00000000-0000-4000-8000-0000000000b1', 20, 200, (select before from spend)),
  null, 'embedding calls stop when the budget is spent');

select * from finish();
rollback;
