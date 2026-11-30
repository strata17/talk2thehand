-- 20261130202134_rls (applied remotely as "0002_rls"): row-level security, grants, visibility view, realtime.
--
-- Model: clients (anon / authenticated) are strictly read-only. Every write
-- goes through the Edge Function using the service role, which bypasses RLS.
-- Defence in depth: RLS is enabled on every table with select-only policies
-- AND the default Supabase write grants are revoked from the client roles.

-- ---------------------------------------------------------------------------
-- Helpers live in a schema that PostgREST does not expose.
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- SECURITY DEFINER so it reads players without going through players' RLS
-- (avoids policy recursion). Empty search_path: everything fully qualified.
create function private.is_room_member(room uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.players p
    where p.room_id = room
      and p.id = (select auth.uid())
  );
$$;

revoke all on function private.is_room_member(uuid) from public;
grant execute on function private.is_room_member(uuid) to authenticated, service_role;

-- Current round's submissions for the caller's own room only.
-- * caller must be a player in the room (joined through players.id = auth.uid())
-- * only the room's current round_no
-- * nothing while players are still submitting (phase 'submitting' / no phase)
-- * player_id is withheld unless the room's phase is 'reveal'
create function private.round_submissions()
returns table (
  id            uuid,
  room_id       uuid,
  card_text     text,
  shuffle_order integer,
  player_id     uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id,
    s.room_id,
    c.text as card_text,
    s.shuffle_order,
    case when r.phase = 'reveal' then s.player_id end as player_id
  from public.players me
  join public.rooms r
    on r.id = me.room_id
  join public.submissions s
    on s.room_id = r.id
   and s.round_no = r.round_no
  join public.cards c
    on c.id = s.card_id
  where me.id = (select auth.uid())
    and r.phase in ('judging', 'reveal');
$$;

revoke all on function private.round_submissions() from public;
grant execute on function private.round_submissions() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Visibility view. security_invoker: it runs with the caller's rights, so the
-- only path to submission data is the definer function above, which enforces
-- room membership and the reveal rule. (A plain definer view over
-- submissions would bypass RLS; an invoker view over submissions would
-- require clients to read submissions directly. Neither is acceptable.)
-- ---------------------------------------------------------------------------
create view public.round_submissions
with (security_invoker = true)
as
  select id, room_id, card_text, shuffle_order, player_id
  from private.round_submissions()
  order by shuffle_order nulls last, id;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.rooms       enable row level security;
alter table public.players     enable row level security;
alter table public.cards       enable row level security;
alter table public.hands       enable row level security;
alter table public.submissions enable row level security;
alter table public.room_decks  enable row level security;

create policy "members read their room"
  on public.rooms for select to authenticated
  using (private.is_room_member(id));

create policy "members read players of their room"
  on public.players for select to authenticated
  using (private.is_room_member(room_id));

create policy "authenticated read cards"
  on public.cards for select to authenticated
  using (true);

create policy "players read their own hand"
  on public.hands for select to authenticated
  using (player_id = (select auth.uid()));

-- submissions, room_decks: RLS enabled with no policies => no client rows.

-- ---------------------------------------------------------------------------
-- Grants: clients may only SELECT, and only where a policy applies.
-- ---------------------------------------------------------------------------
revoke all on table
  public.rooms, public.players, public.cards, public.hands,
  public.submissions, public.room_decks, public.round_submissions
  from public, anon, authenticated;
revoke all on sequence public.cards_id_seq from public, anon, authenticated;

grant select on table
  public.rooms, public.players, public.cards, public.hands, public.round_submissions
  to authenticated;

grant all on table
  public.rooms, public.players, public.cards, public.hands,
  public.submissions, public.room_decks, public.round_submissions
  to service_role;
grant all on sequence public.cards_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- Realtime. Do NOT publish submissions or room_decks: that would leak who
-- submitted which card. hands DELETE events carry only the random hands.id.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.rooms, public.players, public.hands;
