# Talk to the Hand: mobile party game (design)

## Intent and why
The user wants the physical board game "Talk to the Hand" (AS Company, sold at public.gr) as a mobile app, where each player uses their own phone, and wants it shipped on the App Store. The game is a Cards Against Humanity-style party game (18+, 3+ players).

Source game rules (from the product page): each player holds 8 white answer cards. The "Boss" draws a black question card. Players each play the white card they think fits best and read it aloud. The Boss picks the funniest; that player keeps the black card. Most black cards wins. The group decides when to stop. The box has 85 questions and 415 answers.

## Goals
- Players join one shared game from separate phones using a 4-letter room code.
- Full core loop: lobby, deal 8 cards, Boss draws question, players submit, Boss reveals and picks, score, rotate Boss, end game.
- Original content: an original deck of questions and answers written for this app.
- Submittable to the App Store (iOS first; Android falls out of the stack).

## Non-goals (v1)
- Player-written custom cards (triggers Apple's user-generated-content rules: report/block/moderation).
- Accounts, friends lists, purchases, ads, leaderboards, voice chat.
- Copying AS Company's card text, art, name or branding.

## Anti-goals
- A game that desyncs or drops players mid-round on flaky mobile connections.
- App Store rejection because of content rating, missing privacy policy, or trademark/copyright issues.

## Constraints
- Developer machine is Windows 11: no local Xcode. iOS builds must use cloud builds (Expo EAS).
- Apple Developer Program ($99/yr) is required to publish; the user already has an account.
- Mature humour: age rating 18+ (Apple's scale now tops out at 18+; verify at submission).
- The name "Talk to the Hand" and AS Company's cards are their IP. The app needs its own name and content (placeholder: "Hand Talk Party", bundle ID `com.placeholder.handtalk`; the user picks the real ones before first submission).

## Approaches considered
- A. React Native (Expo) + Supabase (chosen). One codebase; Supabase realtime syncs players; iOS builds via cloud from Windows.
- B. Native Swift + Firebase. Rejected (iOS only, needs a Mac).
- C. React Native + custom Node/Rust WebSocket server. Rejected as unnecessary.
- Rust on the phone (Tauri/Dioxus/Slint). Rejected.

## Decided by the user
- Each player on their own phone; ship to the App Store.
- Stack: Expo (React Native, TypeScript, Expo Router) + Supabase (Postgres, Realtime, anonymous auth, Edge Functions).
- Languages: English and Greek decks, each written natively (not translated); room language chosen at room creation. UI localized in both.
- Same-room play: answers read aloud and shown on the Boss's screen; no voice/video.
- Supabase: free plan while building, paid (~$25/month) at launch.
- iOS only for v1 (code stays cross-platform).

## Builder's calls (to be confirmed by the user)
- TypeScript throughout; Expo Router.
- Anonymous sign-in with a player-chosen display name; no accounts.
- Room codes: 4 uppercase letters; rooms expire after inactivity.
- The server (Edge Function + Postgres with RLS) is the authority for dealing, shuffling and scoring. Game state is written only by the `game` Edge Function; clients are read-only via RLS and must never see other hands or who submitted what before the Boss picks.
- Boss rotates clockwise each round. Game ends when the host taps End Game or after a host-chosen number of rounds; the leader wins.
- Starter deck of roughly 100 original questions and 500 original answers per language, adult-themed, no hate content.
- Players who disconnect are skipped; reconnect restores their hand.
- Host = room creator. If the host leaves, host powers pass to the longest-present player; the room closes only when empty.
- Boss disconnects: after a 60-second grace period the round is cancelled, submitted cards return to hands, and the next player becomes Boss. A non-Boss disconnecting for 60 seconds is skipped until they return. If fewer than 3 connected players remain, the game pauses.
- Submissions are shown to the Boss shuffled and anonymous; the submitter is revealed after the pick.
- Ties at game end: co-winners. Hands refill to 8 after each round. When the answer deck runs out, discards are reshuffled. No mulligans in v1.
- Content guardrails: crude and adult humour allowed; no hate content, no sexual content involving minors, no real named individuals. The user reviews the deck before it is seeded to production or submitted.
- Privacy policy: static page (GitHub Pages or Vercel) for App Store Connect. Display names length-limited and lightly profanity-filtered.
- Testing: simulated multi-client test script plus TestFlight.

## Left to the builder
Visual design, app name candidates, icon, sounds/haptics, database schema and function names, test plan, EAS build config, App Store listing text, privacy policy page.
