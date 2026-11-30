# Talk to the Hand app: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An iPhone party game where 3+ people in one room each use their own phone to play a Cards Against Humanity-style game (Boss asks, players answer, Boss picks), shippable to the App Store.

**Architecture:** Expo (React Native, TypeScript, Expo Router) client. Supabase is the backend: Postgres tables with row-level security, realtime subscriptions for sync, and one Edge Function (`game`) that is the only writer of game state. Game rules live in one pure TypeScript module (`engine.ts`) used by the Edge Function and unit-tested with jest.

**Tech Stack:** Expo SDK (current), TypeScript, Expo Router, jest-expo, i18next, Supabase (Postgres, Realtime, Anonymous Auth, Edge Functions), Supabase CLI, EAS Build/Submit, GitHub (`gh`).

**Spec:** docs/superpowers/specs/2026-11-30-talk-to-the-hand-app-design.md

## Global Constraints

- Working name/bundle ID are placeholders: app name "Hand Talk Party", bundle ID `com.placeholder.handtalk`; the user picks the real ones before first submission (rename is cheap until then).
- iOS only for v1; no Android testing or submission.
- Anonymous Supabase auth; players choose a display name; no accounts.
- Room code: exactly 4 uppercase letters A-Z. Minimum 3 connected players. Hand size 8.
- Disconnect grace period: 60 seconds. Boss disconnect: round cancelled, submitted cards return to hands, next player becomes Boss. Fewer than 3 connected players: game pauses.
- Host = room creator; if the host leaves, host passes to the longest-present player; room closes only when empty.
- Submissions are shown to the Boss shuffled and anonymous; submitter revealed after the pick.
- Game ends when the host taps End Game or after the host-chosen round count; ties are co-winners. Hands refill to 8 each round; when the answer deck runs out, discards are reshuffled. No mulligans.
- Content: original text only; English and Greek decks, each written natively (about 100 questions and 500 answers per language). No AS Company text, name, or art. No hate content, no sexual content involving minors, no real named individuals. The user reviews the decks before submission.
- Room language is chosen at room creation; UI strings localized in `en` and `el`.
- App Store age rating: 18+ (verify at submission). Privacy policy hosted on a public static URL.
- Clients never see another player's hand and never see who submitted which card until the Boss picks.

## Review Focus

1. Two players in a room choose the same display name: both join; the second gets a numeric suffix ("Maria 2"). Test in Task 4.
2. Joining with a lowercase or space-padded code ("ab cd ", "abcd"): works the same as "ABCD"; an unknown code returns a readable error, not a crash. Tests in Tasks 2 and 4.
3. Joining a room whose game already started: refused with a clear "game in progress" error. Test in Task 4.
4. A player submits twice in one round, or submits a card not in their hand: second/invalid submission rejected, state unchanged. Test in Task 4.
5. App backgrounded or phone locked for over 60 seconds, then reopened: player returns to the same room with the same hand. Test in Task 8.
6. Greek text (accents, long words, long questions) in the display name and cards does not truncate or overflow card layouts. Check in Task 7.

---

## Task 1: Repo and app scaffold

**Files:**
- Create: Expo project at the repo root (`app/`, `src/`, `package.json`, `app.json`, `tsconfig.json`, `jest.config.js`), `README.md`, `.gitignore`
- Create: `src/i18n/index.ts`, `src/i18n/en.json`, `src/i18n/el.json`
- Test: `tests/i18n.test.ts`

**Interfaces:**
- Produces: `i18n` (initialized i18next instance, default `en`), `t(key)` usable in components; en and el JSON files must have identical key sets.

- [ ] **Step 1:** Work in the repo at the project root (the session's repo checkout; the user's earlier "choose a folder" step is moot), create the Expo TypeScript app with Expo Router, add `jest-expo` and `i18next`/`react-i18next`.
- [ ] **Step 2:** Write the failing test `tests/i18n.test.ts`: `keys(en) equals keys(el)` and `i18n.t('home.create')` returns a non-empty string in both languages.
- [ ] **Step 3:** Run `npx jest tests/i18n.test.ts`; expect FAIL (no i18n module).
- [ ] **Step 4:** Implement `src/i18n/index.ts` and the two JSON files with keys for home, lobby, round, results, errors (add keys as later tasks need them).
- [ ] **Step 5:** Run the test; expect PASS. Run `npx expo start` once to confirm the app boots.
- [ ] **Step 6:** Commit `chore: scaffold expo app` and push to the session's GitHub repo (`strata17/talk2thehand`) on the session branch. The user owns the repo.

## Task 2: Game engine (pure rules)

**Files:**
- Create: `supabase/functions/_shared/engine.ts` (no imports, no Deno or Node APIs, so jest and Deno can both load it)
- Test: `tests/engine.test.ts`

**Interfaces:**
- Produces (all pure; randomness passed in as `rng: () => number`):
  - `normalizeCode(input: string): string` (trim, remove inner spaces, uppercase)
  - `isValidCode(code: string): boolean` (exactly 4 letters A-Z)
  - `makeRoomCode(rng: () => number, taken: Set<string>): string`
  - `uniqueName(name: string, existing: string[]): string` ("Maria" then "Maria 2", "Maria 3")
  - `shuffle<T>(items: T[], rng: () => number): T[]`
  - `dealHands(deck: string[], playerIds: string[], handSize = 8): { hands: Record<string, string[]>; deck: string[] }`
  - `refillHand(hand: string[], deck: string[], discards: string[], rng: () => number, handSize = 8): { hand: string[]; deck: string[]; discards: string[] }` (reshuffles discards into the deck when it runs out)
  - `nextBoss(order: string[], currentBoss: string, connected: Set<string>): string | null`
  - `canPlay(connectedCount: number): boolean` (true for 3 or more)
  - `winners(scores: Record<string, number>): string[]` (all players tied for the highest score; empty object returns `[]`)

- [ ] **Step 1:** Write failing tests with these assertions: `normalizeCode(' ab cd ') === 'ABCD'`; `isValidCode('AB1D')` false; `makeRoomCode` never returns a code in `taken`; `uniqueName('Maria', ['Maria']) === 'Maria 2'` and `['Maria','Maria 2'] -> 'Maria 3'`; `dealHands` gives each of 4 players 8 distinct cards and no card appears twice overall; `refillHand` with an empty deck reshuffles discards (no card lost or duplicated); `nextBoss` skips a disconnected player and wraps around; `canPlay(2)` false, `canPlay(3)` true; `winners({a:2,b:2,c:1})` equals `['a','b']`.
- [ ] **Step 2:** Run `npx jest tests/engine.test.ts`; expect FAIL.
- [ ] **Step 3:** Implement each function in `engine.ts` with the signatures above.
- [ ] **Step 4:** Run the tests; expect PASS. Commit `feat: pure game engine`.

## Task 3: Database schema, row-level security, visibility views

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `supabase/migrations/0002_rls.sql`
- Test: `supabase/tests/rls.test.sql` (pgTAP; run with `supabase test db`, which needs Docker)

**Interfaces:**
- Produces tables: `rooms(id, code unique, language, host_id, status, phase, round_no, max_rounds, boss_id, question_id, last_activity, created_at)`, `players(id = auth.uid, room_id, name, score, seat, last_seen)`, `cards(id, language, kind, text)`, `hands(room_id, player_id, card_id)`, `submissions(id, room_id, round_no, player_id, card_id, shuffle_order)`, `room_decks(room_id, question_order, answer_order, discards)` (no client access).
- Produces view `round_submissions(id, room_id, card_text, shuffle_order, player_id)` where `player_id` is null unless the room phase is `reveal`.
- Status values: `lobby | playing | ended`. Phase values: `submitting | judging | reveal`.

- [ ] **Step 1:** Write failing pgTAP tests: player A cannot select player B's `hands` rows; a player can select their own; clients cannot select `submissions` or `room_decks` directly; `round_submissions.player_id` is null during `judging` and populated during `reveal`; a user outside a room sees none of its `rooms` or `players` rows.
- [ ] **Step 2:** Run `supabase test db`; expect FAIL.
- [ ] **Step 3:** Write the migrations (tables, RLS enabled everywhere, select-only policies, no insert/update policies for clients, the view, and Realtime publication for `rooms`, `players`, `hands`, and the view's source via a table `submissions_changes` if needed).
- [ ] **Step 4:** Run `supabase test db`; expect PASS. Commit `feat: schema and RLS`.
- [ ] **Step 5:** After the user confirms the Supabase project (their account, free plan), run `supabase link` and `supabase db push`.

## Task 4: `game` Edge Function

**Files:**
- Create: `supabase/functions/game/index.ts`, `supabase/functions/game/actions.ts`
- Test: `tests/game.integration.test.ts` (runs against a local `supabase start` stack with 4 simulated anonymous clients)

**Interfaces:**
- Consumes: `engine.ts` from Task 2; schema from Task 3.
- Produces: `POST /functions/v1/game` with body `{ action, ...args }` and a Bearer anonymous JWT. Actions and returns:
  - `createRoom({ name, language: 'en' | 'el', maxRounds?: number }) -> { code, roomId }`
  - `joinRoom({ code, name }) -> { roomId }`
  - `startGame({ roomId })` (host only, needs 3 connected players)
  - `submitCard({ roomId, cardId })`
  - `pickWinner({ roomId, submissionId })` (Boss only)
  - `nextRound({ roomId })` (Boss or host; refills hands, rotates Boss)
  - `endGame({ roomId })` (host only)
  - `leaveRoom({ roomId })`
  - `heartbeat({ roomId })` (updates `players.last_seen`)
  - Errors: `{ error: 'unknown_code' | 'game_in_progress' | 'not_in_hand' | 'already_submitted' | 'not_boss' | 'not_host' | 'not_enough_players' }` with HTTP 4xx.

- [ ] **Step 1:** Write failing integration tests for: full round (create, 2 joins, start, 2 submissions, Boss picks, winner's score is 1, Boss rotates); Review Focus 1 (duplicate names get suffix), 2 (lowercase and padded code joins, bad code gives `unknown_code`), 3 (`game_in_progress`), 4 (double submit gives `already_submitted`, foreign card gives `not_in_hand`, state unchanged); non-Boss `pickWinner` gives `not_boss`; `endGame` returns co-winners on a tie.
- [ ] **Step 2:** Run `supabase start` then `npx jest tests/game.integration.test.ts`; expect FAIL.
- [ ] **Step 3:** Implement `index.ts` (JWT -> user id, dispatch) and `actions.ts` (one function per action, service-role client, using engine functions; each action validates room membership and phase).
- [ ] **Step 4:** Run the integration tests; expect PASS. Commit `feat: game edge function`.
- [ ] **Step 5:** `supabase functions deploy game`.

## Task 5: Decks (English and Greek)

**Files:**
- Create: `content/en.json`, `content/el.json`, `supabase/seed.sql` (generated), `scripts/build-seed.ts`
- Test: `tests/decks.test.ts`

**Interfaces:**
- Content shape: `{ "questions": string[], "answers": string[] }`. A question may contain `____` as the blank marker.
- Produces seed rows for `cards(language, kind, text)`.

- [ ] **Step 1:** Write failing tests: each language has at least 100 questions and 500 answers; no empty or duplicate strings within a list; no string over 140 characters; the Greek file contains Greek letters in every entry and the English file has none.
- [ ] **Step 2:** Run `npx jest tests/decks.test.ts`; expect FAIL.
- [ ] **Step 3:** Write both decks natively in each language (not translations of each other) following the content rules in Global Constraints; implement `scripts/build-seed.ts` to emit `seed.sql`.
- [ ] **Step 4:** Run the tests; expect PASS. Commit `feat: en and el decks`.
- [ ] **Step 5:** Send the decks to the user for content review. Do not seed production until they approve.

## Task 6: Client data layer

**Files:**
- Create: `src/lib/supabase.ts`, `src/lib/api.ts`, `src/lib/useRoom.ts`
- Test: `tests/api.test.ts` (fetch mocked)

**Interfaces:**
- Produces: `supabase` client (AsyncStorage session, anonymous sign-in on first launch); `api.createRoom/joinRoom/startGame/submitCard/pickWinner/nextRound/endGame/leaveRoom/heartbeat` mirroring Task 4 signatures and throwing `GameError` with the `error` code; `useRoom(roomId): { room, players, hand, submissions, me }` subscribing to Realtime and refetching on reconnect.

- [ ] **Step 1:** Write failing test: `api.joinRoom` maps an `unknown_code` response to a `GameError` with `code === 'unknown_code'`.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3:** Implement the three files. `useRoom` returns the player's own `hand` only.
- [ ] **Step 4:** Run the test; expect PASS. Commit `feat: client data layer`.

## Task 7: Home, Lobby, and Round screens

**Files:**
- Create: `app/index.tsx` (name entry, Create/Join), `app/room/[id]/lobby.tsx`, `app/room/[id]/round.tsx`, `app/room/[id]/results.tsx`, `src/components/Card.tsx`
- Test: `tests/screens.test.tsx` (react-native testing library)

**Interfaces:**
- Consumes: `api` and `useRoom` from Task 6; strings from Task 1 i18n.
- Screens: Home (name, language pick on create, code entry on join); Lobby (code shown large, player list, host Start button disabled under 3 players); Round (player view: question plus own 8 cards, tap to submit, "waiting" after submit; Boss view: question, waiting count, then anonymous shuffled answers to tap; reveal shows winner and submitter; Next round button); Results (scores, co-winners highlighted, host's End Game).

- [ ] **Step 1:** Write failing tests: Home with join code input " ab cd " calls `api.joinRoom` with "ABCD"; Lobby Start button disabled with 2 players and enabled with 3 for the host only; Round shows exactly the player's own hand and no submitter names during `judging`; Review Focus 6: a Greek question of 120 characters and a 30-character Greek name render inside `Card` without exceeding the card's bounds (assert `numberOfLines`/`adjustsFontSizeToFit` props set).
- [ ] **Step 2:** Run `npx jest tests/screens.test.tsx`; expect FAIL.
- [ ] **Step 3:** Implement the screens and `Card`. Visual design is the builder's call: dark theme, large readable type, playful but clean.
- [ ] **Step 4:** Run the tests; expect PASS. Commit `feat: game screens`.
- [ ] **Step 5:** Manual check on iOS Simulator or Expo Go on the user's iPhone with 3 clients (user-run).

## Task 8: Disconnects, reconnect, host handover

**Files:**
- Modify: `supabase/functions/game/actions.ts` (a `sweep` step run at the start of every action), `src/lib/useRoom.ts` (heartbeat every 15 s; on `AppState` active, rejoin and refetch)
- Test: `tests/game.integration.test.ts` (extend), `tests/reconnect.test.ts`

**Interfaces:**
- Produces: a player whose `last_seen` is older than 60 s is "disconnected" (excluded from `connected`); Boss disconnected >60 s cancels the round (submissions returned to hands, next Boss chosen via `nextBoss`); fewer than 3 connected sets `rooms.phase` paused state shown in the UI as a "Waiting for players" banner; host disconnected/leaves passes `host_id` to the longest-present player.

- [ ] **Step 1:** Write failing tests: with the clock advanced 61 s, a silent Boss cancels the round and every submitted card is back in its hand; a silent non-Boss is skipped and the round continues; a silent host hands over to the longest-present player; Review Focus 5: a player silent for 90 s who sends `heartbeat` again keeps the same 8-card hand.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement the sweep and client heartbeat/AppState handling.
- [ ] **Step 4:** Run the tests; expect PASS. Commit `feat: disconnect handling`.

## Task 9: Release prep (TestFlight and App Store)

**Files:**
- Create: `eas.json`, `docs/privacy-policy.md` (published to GitHub Pages), `docs/app-store-listing.md`, `assets/icon.png`, `assets/splash.png`
- Modify: `app.json` (name, bundle ID, version, `ITSAppUsesNonExemptEncryption: false`)

- [ ] **Step 1:** Check by hand: runs on a real iPhone via Expo Go with 3 devices, a full game in English and in Greek.
- [ ] **Step 2:** Write the privacy policy (data collected: chosen display name, anonymous ID, room activity; no tracking; no ads) and publish it on GitHub Pages; record the URL.
- [ ] **Step 3:** The user creates/uses the Apple Developer account, picks the real name and bundle ID, and moves Supabase to the paid plan; then update `app.json`.
- [ ] **Step 4:** `eas build --platform ios --profile production`, then `eas submit` to TestFlight; the user plays a full game from the build.
- [ ] **Step 5:** Fill in the App Store listing (EN and EL), answer the age-rating questionnaire (18+), add screenshots, and submit for review. Expect Apple's guideline 1.2 questions only if user-generated content exists; v1 has none.


## Task 3b: Schema hardening and bot support (added after review)

**Files:**
- Create: a new timestamped migration `supabase/migrations/<14-digit version>_hardening.sql` (apply with `apply_migration`, then name the repo file to the recorded version), `supabase/config.toml` (from `supabase init`, no secrets)
- Modify: `supabase/tests/rls.test.sql`; `supabase/functions/game/actions.ts` and `helpers.ts` only where the schema change requires it
- Test: `supabase/tests/rls.test.sql`, `tests/game.integration.test.ts`

**Interfaces:**
- Produces: `players.is_bot boolean not null default false`; `players.id`, `rooms.host_id`, `rooms.boss_id` no longer reference `auth.users` (bots have no auth user); composite foreign keys `(room_id, player_id) -> players(room_id, id)` on `hands` and `submissions`; `unique(room_id, round_no, shuffle_order)` on `submissions`; case-insensitive unique player name per room; revoked default privileges so new public tables/functions grant nothing to anon/authenticated; helper functions stay in `private`.

- [ ] **Step 1:** Extend pgTAP tests: anon cannot select hands/players/round_submissions/cards and cannot write; `round_submissions` for lobby (phase null) and `ended` rooms; a user cannot see another room's hand; hands/submissions cannot reference a player from another room; duplicate names differing only in case are rejected; bot players can be host/boss without an auth user.
- [ ] **Step 2:** Run against the local Postgres harness and the dev project (rolled back); expect FAIL.
- [ ] **Step 3:** Write and apply the migration; keep RLS and privacy invariants; adjust `leaveRoom`/`joinRoom` paths for the changed foreign keys.
- [ ] **Step 4:** Run pgTAP and the integration suite; expect PASS. Commit `feat: schema hardening and bot support`.

## Task 10: Practice mode with bots (added after user request)

**Files:**
- Modify: `supabase/functions/game/actions.ts`, `helpers.ts`, `src/lib/api.ts`, `src/lib/types.ts`, `app/index.tsx`, `src/i18n/en.json`, `src/i18n/el.json`
- Test: `tests/game.integration.test.ts`, `tests/gameHelpers.test.ts`, `tests/screens.test.tsx`, `tests/api.test.ts`

**Interfaces:**
- Consumes: Task 3b schema (`players.is_bot`), Task 4 actions, Task 8 connected-player rules (bots are always connected, never swept).
- Produces: `createRoom({ name, language, maxRounds?, practice?: boolean })`; with `practice: true` the room gets two bot players with fixed friendly names per language; bots submit a random card from their hand as soon as a round starts (inside the same transaction as startGame/nextRound/restartRound/cancelRound), pick a random submission when they are Boss, and never count as disconnected. Home screen button "Practice with bots" / Greek equivalent. A practice room needs only one human to start (bots count towards the 3 minimum).

- [ ] **Step 1:** Write failing tests: practice createRoom returns a room with 3 players (1 human, 2 bots); startGame succeeds with one human; after startGame the bots' cards are already in submissions and the human can submit; when a bot is Boss the round advances to reveal without human input; bots never get removed by the disconnect sweep; non-practice rooms are unaffected; Home shows the practice button and calls `api.createRoom` with `practice: true`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Bot decisions use a crypto rng; they must not reveal anything to clients beyond what a human player could see (bot submissions appear only via the anonymous view).
- [ ] **Step 4:** Run all suites and the live integration suite; expect PASS. Commit `feat: practice mode with bots`.

## Self-review notes

- Every spec section maps to a task: stack (1, 3, 4), lobby/loop (4, 7), anonymity and hand privacy (3), disconnect/host rules (8), decks and languages (5), release and App Store constraints (9), iOS only and placeholders (Global Constraints).
- Names are consistent across tasks (`normalizeCode`, `nextBoss`, `winners`, `api.*`, `useRoom`, error codes).
