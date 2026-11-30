-- RLS / visibility tests for the game schema (pgTAP).
-- Run with `supabase test db`. Everything happens in one transaction that is
-- rolled back at the end, so no test rows are left behind.
--
-- Actors:
--   A, B     members of room R1
--   C        member of room R2 (a different room)
--   O        outsider: authenticated but in no room
begin;
create extension if not exists pgtap with schema extensions;

select plan(48);

-- ---------------------------------------------------------------------------
-- Fixtures (as the migration owner, which bypasses RLS like the service role)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'rls-test-a@example.test'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'rls-test-b@example.test'),
  ('cccccccc-0000-4000-8000-000000000003', 'rls-test-c@example.test'),
  ('dddddddd-0000-4000-8000-000000000004', 'rls-test-o@example.test');

insert into public.cards (id, language, kind, text) values
  (900001, 'en', 'question', 'rls-test question'),
  (900002, 'en', 'answer',   'rls-test answer 2'),
  (900003, 'en', 'answer',   'rls-test answer 3'),
  (900004, 'en', 'answer',   'rls-test answer 4'),
  (900005, 'en', 'answer',   'rls-test answer 5'),
  (900006, 'en', 'answer',   'rls-test answer 6');

insert into public.rooms (id, code, language, host_id, status, phase, round_no, boss_id, question_id) values
  ('11111111-0000-4000-8000-000000000001', 'QZQX', 'en',
   'aaaaaaaa-0000-4000-8000-000000000001', 'playing', 'judging', 2,
   'cccccccc-0000-4000-8000-000000000003', 900001),
  ('22222222-0000-4000-8000-000000000002', 'QZQY', 'en',
   'cccccccc-0000-4000-8000-000000000003', 'lobby', null, 0, null, null);

insert into public.players (id, room_id, name, seat) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', 'Alice', 0),
  ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', 'Bob',   1),
  ('cccccccc-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000002', 'Carol', 0);

insert into public.hands (room_id, player_id, card_id) values
  ('11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 900004),
  ('11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 900006),
  ('11111111-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 900005);

-- current round (2): A played 900002, B played 900003; stale round 1: A played 900006
insert into public.submissions (room_id, round_no, player_id, card_id, shuffle_order) values
  ('11111111-0000-4000-8000-000000000001', 2, 'aaaaaaaa-0000-4000-8000-000000000001', 900002, 1),
  ('11111111-0000-4000-8000-000000000001', 2, 'bbbbbbbb-0000-4000-8000-000000000002', 900003, 0),
  ('11111111-0000-4000-8000-000000000001', 1, 'aaaaaaaa-0000-4000-8000-000000000001', 900006, 0);

insert into public.room_decks (room_id, question_order, answer_order, discards) values
  ('11111111-0000-4000-8000-000000000001', '{900001}', '{900004,900005}', '{}');

-- ---------------------------------------------------------------------------
-- Structure: RLS everywhere, helpers hardened, view invoker, realtime
-- ---------------------------------------------------------------------------
select ok(
  (select bool_and(c.relrowsecurity) from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('rooms','players','cards','hands','submissions','room_decks')
   having count(*) = 6),
  'RLS is enabled on all six game tables');

select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname in ('is_room_member','round_submissions')
   having count(*) = 2),
  'policy helpers are SECURITY DEFINER with an empty search_path');

select ok(
  (select c.reloptions @> array['security_invoker=true'] from pg_class c
    where c.oid = 'public.round_submissions'::regclass),
  'round_submissions view runs with the caller''s rights (security_invoker)');

select set_eq(
  $$ select tablename::text from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' $$,
  array['rooms','players','hands'],
  'realtime publishes exactly rooms, players, hands (not submissions/room_decks)');

-- ---------------------------------------------------------------------------
-- Player A (member of R1), phase = judging
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*)::int from public.hands), 2,
  'A sees exactly their own two hand rows');
select is((select count(*)::int from public.hands
            where player_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 0,
  'A cannot see B''s hand');

select throws_ok('select * from public.submissions', '42501', null,
  'A cannot select submissions directly');
select throws_ok('select * from public.room_decks', '42501', null,
  'A cannot select room_decks directly');

select is((select count(*)::int from public.rooms), 1, 'A sees their own room only');
select is((select count(*)::int from public.players), 2, 'A sees both players of R1');
select is((select count(*)::int from public.players
            where room_id = '22222222-0000-4000-8000-000000000002'), 0,
  'A cannot see players of R2');
select ok((select count(*) from public.cards) >= 6, 'cards are readable by authenticated users');

select is((select count(*)::int from public.round_submissions), 2,
  'round_submissions shows only the current round''s submissions');
select is((select count(*)::int from public.round_submissions where player_id is not null), 0,
  'round_submissions.player_id is null during judging');
select set_eq(
  $$ select card_text from public.round_submissions $$,
  array['rls-test answer 2','rls-test answer 3'],
  'round_submissions exposes the card texts during judging');

-- writes are denied on every table
select throws_ok($$ insert into public.rooms (code, language) values ('QZQZ','en') $$,
  '42501', null, 'A cannot insert rooms');
select throws_ok($$ update public.rooms set phase = 'reveal' $$,
  '42501', null, 'A cannot update rooms');
select throws_ok($$ delete from public.rooms $$,
  '42501', null, 'A cannot delete rooms');
select throws_ok($$ insert into public.players (id, room_id, name)
                    values ('aaaaaaaa-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', 'X') $$,
  '42501', null, 'A cannot insert players (cannot join a room directly)');
select throws_ok($$ update public.players set score = 99 $$,
  '42501', null, 'A cannot update players');
select throws_ok($$ delete from public.players $$,
  '42501', null, 'A cannot delete players');
select throws_ok($$ insert into public.hands (room_id, player_id, card_id)
                    values ('11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 900003) $$,
  '42501', null, 'A cannot insert hands');
select throws_ok($$ update public.hands set card_id = 900003 $$,
  '42501', null, 'A cannot update hands');
select throws_ok($$ delete from public.hands $$,
  '42501', null, 'A cannot delete hands');
select throws_ok($$ insert into public.cards (language, kind, text) values ('en','answer','x') $$,
  '42501', null, 'A cannot insert cards');
select throws_ok($$ update public.cards set text = 'x' $$,
  '42501', null, 'A cannot update cards');
select throws_ok($$ delete from public.cards $$,
  '42501', null, 'A cannot delete cards');
select throws_ok($$ insert into public.submissions (room_id, round_no, player_id, card_id)
                    values ('11111111-0000-4000-8000-000000000001', 2, 'aaaaaaaa-0000-4000-8000-000000000001', 900004) $$,
  '42501', null, 'A cannot insert submissions');
select throws_ok($$ update public.submissions set player_id = null $$,
  '42501', null, 'A cannot update submissions');
select throws_ok($$ delete from public.submissions $$,
  '42501', null, 'A cannot delete submissions');
select throws_ok($$ insert into public.room_decks (room_id) values ('22222222-0000-4000-8000-000000000002') $$,
  '42501', null, 'A cannot insert room_decks');
select throws_ok($$ update public.room_decks set discards = '{}' $$,
  '42501', null, 'A cannot update room_decks');
select throws_ok($$ delete from public.room_decks $$,
  '42501', null, 'A cannot delete room_decks');
select throws_ok($$ delete from public.round_submissions $$,
  null, null, 'A cannot write through the round_submissions view');
select ok(not (has_table_privilege('public.round_submissions', 'INSERT')
            or has_table_privilege('public.round_submissions', 'UPDATE')
            or has_table_privilege('public.round_submissions', 'DELETE')),
  'authenticated holds no write privilege on round_submissions');

-- ---------------------------------------------------------------------------
-- Player B sees own hand, not A's
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.hands), 1, 'B sees exactly their own hand row');
select is((select count(*)::int from public.hands
            where player_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'B cannot see A''s hand');

-- ---------------------------------------------------------------------------
-- C: member of a different room (R2)
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.players
            where room_id = '11111111-0000-4000-8000-000000000001'), 0,
  'C (other room) cannot see players of R1');
select is((select count(*)::int from public.rooms
            where id = '11111111-0000-4000-8000-000000000001'), 0,
  'C (other room) cannot see R1');
select is((select count(*)::int from public.round_submissions), 0,
  'C (other room) sees no round_submissions of R1');

-- ---------------------------------------------------------------------------
-- O: outsider in no room
-- ---------------------------------------------------------------------------
set local request.jwt.claims to '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select count(*)::int from public.rooms), 0, 'outsider sees no rooms');
select is((select count(*)::int from public.players), 0, 'outsider sees no players');
select is((select count(*)::int from public.hands), 0, 'outsider sees no hands');
select is((select count(*)::int from public.round_submissions), 0,
  'outsider sees nothing in round_submissions');

-- ---------------------------------------------------------------------------
-- anon (not signed in) gets nothing at all
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select * from public.rooms', '42501', null, 'anon cannot read rooms');

-- ---------------------------------------------------------------------------
-- Phase reveal: A now learns who submitted what
-- ---------------------------------------------------------------------------
reset role;
update public.rooms set phase = 'reveal' where id = '11111111-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*)::int from public.round_submissions where player_id is null), 0,
  'round_submissions.player_id is populated during reveal');
select set_eq(
  $$ select card_text || '=' || player_id::text from public.round_submissions $$,
  array['rls-test answer 2=aaaaaaaa-0000-4000-8000-000000000001',
        'rls-test answer 3=bbbbbbbb-0000-4000-8000-000000000002'],
  'reveal maps each current-round card to its submitter');

-- ---------------------------------------------------------------------------
-- Phase submitting: nothing is shown until judging starts
-- ---------------------------------------------------------------------------
reset role;
update public.rooms set phase = 'submitting' where id = '11111111-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*)::int from public.round_submissions), 0,
  'round_submissions is empty while players are still submitting');

reset role;
select * from finish();
rollback;
