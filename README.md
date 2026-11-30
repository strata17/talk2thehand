# Hand Talk Party

A multiplayer iPhone party game (Expo + Supabase). English and Greek.

## Develop

    npm install
    npx expo start      # run on iOS device/simulator via Expo Go or dev build

## Test

    npm test            # jest (jest-expo); tests live in tests/
    npm run typecheck   # tsc --noEmit

Pure game logic lives in `supabase/functions/_shared/` and is unit-tested from `tests/`.
