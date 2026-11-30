# Release checklist (TestFlight and App Store)

Legend: **[USER]** needs you or your Apple account. **[CLAUDE]** can be done in the repo. **[ASK FIRST]** costs money, publishes something or is hard to undo: always confirm before doing it.

Prepared in the repo already: `eas.json`, `app.json` release fields, placeholder icon/splash, `docs/privacy-policy.md`, `docs/app-store-listing.md`.

## 0. Decisions (blocking everything below)

1. **[USER]** Pick the real app name from `docs/app-store-listing.md` and check it is free in App Store Connect (names are unique across the store).
2. **[USER]** Pick the final bundle ID (reverse-DNS, e.g. `com.yourname.yourapp`). It cannot be changed once the app exists in App Store Connect.
3. **[USER]** Decide the contact email and support URL (privacy policy and listing need them).

## 1. Accounts and costs

4. **[USER] [ASK FIRST: money]** Enrol in the Apple Developer Program (about 99 USD/year, may take up to a couple of days to approve). https://developer.apple.com/programs/
5. **[USER]** Create a free Expo account: https://expo.dev/signup
6. **[USER] [ASK FIRST: money]** Move the Supabase project to the paid (Pro) plan: free projects pause after inactivity and have no backups. Check the project is in region eu-central-1.
7. **[USER]** In App Store Connect create the app record (My Apps > + > New App): platform iOS, name, primary language, bundle ID, SKU (any unique string). Note the numeric **App ID** (App Information > General) for `ascAppId`.

## 2. Real-device check (before building)

8. **[USER]** Run on real iPhones with Expo Go on 3 devices:
   `npx expo start` and scan the QR code on each phone.
   Play one full game in English and one in Greek. Note any bugs.

## 3. Privacy policy hosting

8a. **[CLAUDE / USER] Pre-publish verification (blocks step 9).** The policy makes claims that must be true:
   - Retention: build and verify a cleanup job (e.g. scheduled Supabase job) that actually DELETES expired rooms and their player/game rows, not just stops the room code working. Verify by creating a room, letting it expire (or shortening the window in a test project) and querying the tables.
   - Privacy of hands and room data: verify against the real RLS policies that a player cannot read other players' private cards or rooms they are not in (test with two anonymous users).
   - Leaving a room and closing the app really stops further data being added (no background writes or presence pings after leave/close).
   - Region: confirm in the Supabase dashboard that the project is in eu-central-1 (the policy states EU storage in Frankfurt).
   - Encryption in transit: confirm the app only talks to the Supabase HTTPS/WSS endpoints (no plain http/ws URLs).
   Then remove the `[RETENTION ...]` and `[TO CONFIRM ...]` markers in `docs/privacy-policy.md`, or reword the policy to match what is really implemented.

9. **[ASK FIRST: publishing]** Publish the privacy policy on GitHub Pages. First fill every `[bracketed placeholder]` in `docs/privacy-policy.md`. Do NOT publish the whole `/docs` folder: it also contains `docs/superpowers/` plans and specs and the listing drafts. Instead, at publish time create a dedicated folder `docs/public/` containing only a copy of the finished policy (`mkdir -p docs/public && cp docs/privacy-policy.md docs/public/privacy-policy.md`), commit it. Pages only offers `/` or `/docs` for branch deploy, so set Source to GitHub Actions and use a workflow that uploads `docs/public/` only (or use a separate public repo). If the repository itself is public, `docs/superpowers/` and the listing drafts remain readable on GitHub regardless of Pages: keep the repo private, or move the policy to a separate public repo, if that matters to you. Check that `docs/superpowers/` and the listing drafts are not reachable on the published site. Record the final URL, e.g. `https://<user>.github.io/<repo>/privacy-policy`.
10. **[USER]** Open the URL in a browser and confirm it loads without login.

## 3b. EU Digital Services Act

9a. **[USER]** Because the app is distributed in Greece and the EU, complete the Digital Services Act trader-status declaration in App Store Connect (Business / Agreements, Tax and Banking, or the app's distribution settings, wherever Apple currently places it): declare whether you act as a trader, and if so provide the contact details Apple requires (they can be shown on the EU product page). Without it the app may be unavailable in the EU storefronts. Verify the current wording in App Store Connect.

## 4. Update the app config

11. **[CLAUDE, after steps 0 and 7]** Edit `app.json`: set `expo.name`, `expo.ios.bundleIdentifier` to the final values (keep `version` `1.0.0`). Edit `eas.json` `submit.production.ios`: `appleId`, `ascAppId`, `appleTeamId`. `assets/locales/*.json` `CFBundleDisplayName` should match the final name (add a Greek display name if wanted).
    **TODO before submission:** `assets/locales/el.json` currently has the same English `CFBundleDisplayName` as `en.json` as a placeholder. Localize the Greek display name (or consciously keep it the same).
12. **[CLAUDE]** Replace the placeholder art (`assets/images/icon.png`, `splash-icon.png`) with final artwork if available. Icon must be 1024x1024 PNG with no transparency.
13. **[CLAUDE]** Put the real Supabase URL and anon key into the production environment (EAS environment variables or secrets; never commit service-role keys): `eas env:create --environment production` (the anon key is public by design, the service-role key must never be in the app).

## 5. Build and TestFlight

14. **[USER]** Log in and link the project:
    ```
    npm install -g eas-cli
    eas login
    eas init
    ```
15. **[USER] [ASK FIRST: uses Apple account, build credits]** Production build. Answer yes to letting EAS manage certificates and sign in with your Apple ID when asked:
    ```
    eas build --platform ios --profile production
    ```
    (Optional first: `eas build --platform ios --profile preview` for an internal ad-hoc build; it needs devices registered with `eas device:create`.)
16. **[USER] [ASK FIRST: uploads to your App Store Connect]** Submit to TestFlight:
    ```
    eas submit --platform ios --profile production --latest
    ```
17. **[USER]** In App Store Connect > TestFlight: wait for processing, answer the export-compliance prompt if shown (the app sets `ITSAppUsesNonExemptEncryption: false`), add yourself and 2 friends as internal testers (install the TestFlight app).
18. **[USER]** Play one full game from the TestFlight build on 3 phones, in English and Greek.

## 6. App Store listing

19. **[USER]** Fill the listing in App Store Connect from `docs/app-store-listing.md` (English and Greek): subtitle, promotional text, description, keywords, support URL, privacy policy URL, category.
20. **[USER]** Answer the age-rating questionnaire (answers are in the listing doc; target 18+).
21. **[USER]** App Privacy: choose "Data Not Collected" only if the app really sends nothing identifiable. Our app stores a display name and an anonymous user ID linked to the session, so declare **User ID** and **Name/Other user content** as collected, not used for tracking, used for app functionality. Check with the final build.
22. **[USER]** Upload screenshots (shot list in listing doc). 6.9" iPhone size is required; others scale from it.
23. **[USER]** Fill App Review notes (draft in listing doc). **Risk:** the game needs 3 players. See the risk note there; strongly consider a solo demo mode before submitting.
24. **[USER]** Pick the build in the version page, set pricing (free or paid), availability and release method (manual release recommended).

## 7. Submit

25. **[USER] [ASK FIRST: submits publicly]** Click "Add for Review", then "Submit for Review". Review typically takes 1-3 days. Expect questions under guideline 1.2 only if there is user-generated content; v1 has none (display names only, no free text visible to others beyond that; confirm with the final app).
26. **[USER]** If rejected: read the Resolution Center message, and tell Claude what it says so the fix can be made in the repo.

## 8. After approval

27. **[USER]** Release manually, play on the live build, keep the Supabase plan active.
