# Testing Hand Talk Party

## Automated (no devices needed)
```bash
npm install
npx jest              # unit + screen tests
npx tsc --noEmit      # type check
```
Live backend tests (need the dev Supabase project and anonymous sign-ins enabled) are described in `supabase/tests/README.md` (`RUN_INTEGRATION=1`, `jest.integration.config.js`).

## Play it on your iPhone
1. Clone the repo, check out `claude/compassionate-maxwell-n7izes`, run `npm install`.
2. Copy `.env.example` to `.env` (`copy .env.example .env` in Command Prompt, `Copy-Item .env.example .env` in PowerShell). It already holds the dev project URL and publishable key; the key is public by design.
3. `npx expo start`, then scan the QR code with **Expo Go** on the iPhone.
4. You need 3 players. Options: three phones; or **Practice mode** (Home → "Practice with bots") to play alone against two bots (once Task 10 lands).
5. The `cards` table must contain the decks (`supabase/seed.sql`). On the dev project this was seeded for testing only; production seeding waits for the content review.

## Known limits
- iOS only. No Mac, so no iOS simulator; use a real iPhone with Expo Go.
- If Expo Go reports an SDK version mismatch, a development build (EAS) is needed instead.
- Not yet run on a physical device: check layouts with long Greek text on a small iPhone.
