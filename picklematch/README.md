# PickleMatch

A mobile app for the pickleball community. It lets you find and set up matches, confirm results, track your own PMR rating, browse courts, and join clubs and tournaments.
Stack: **Expo (SDK 58) + React Native + TypeScript + expo-router**, backend **Supabase** (Postgres, Auth, RLS, RPC functions).

> All data in `supabase/seed.sql` is **demo** data. That includes the players, the Prague venues (addresses and links are illustrative) and the clubs, and the app marks them with a "DEMO" badge. PMR is our own rating and **not DUPR** (see [docs/RATING.md](docs/RATING.md)).

## Structure
- `supabase/migrations/`: schema, rating engine, RPC functions for matches and community, RLS and grants.
  - All writes go through `SECURITY DEFINER` RPCs that check `auth.uid()`.
  - Direct table writes are blocked, except chat messages, club posts and marking notifications as read.
- `supabase/seed.sql`: demo data for Prague.
  - 10 players, password `demo1234`, e.g. `anna@demo.picklematch.app`, `tomas@…`, `petra@…`, `jakub@…`.
  - 8 venues, 2 clubs, events, and match history.
- `src/app/`: screens (expo-router). `src/lib/api.ts` holds the typed RPC client.
- `dev/`: local stand-in for Supabase: a gateway that speaks the Auth and PostgREST RPC API on top of plain Postgres.
- `tests/db.test.mjs`: DB tests covering concurrency, permissions and the rating. `e2e/walkthrough.mjs` is a Playwright run through the app.

## Running against a real Supabase (recommended)
```bash
npm install
supabase init               # creates supabase/config.toml (keeps migrations and seed)
supabase start              # or link to a cloud project: supabase link
supabase db reset           # migrations + seed (cloud: supabase db push, then run seed.sql in the SQL editor)
cp .env.example .env        # set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npx expo start              # Expo Go / simulator; or: npx expo start --web
```
The live chat over Supabase Realtime turns on automatically for any URL that is not localhost (or set `EXPO_PUBLIC_SUPABASE_REALTIME=1`). Without Realtime, chat refreshes when the screen opens or on pull-to-refresh.

## Running locally without Docker (how it was verified)
You need PostgreSQL 16 on port 54322 with user `postgres` (no password, localhost).
```bash
npm install
cp .env.example .env
npm run db:reset            # creates DB picklematch: auth shim + migrations + seed
npm run gateway             # http://127.0.0.1:54321 – Supabase API stand-in
npm run web                 # http://localhost:8081 (do not run Metro with CI=1, it stops watching file changes)
```
Then sign in on the login screen with one of the "Demo" buttons (Anna, Tomáš, Petra, Jakub…).

## Self-contained web demo (no server)
```bash
node scripts/build-demo.mjs        # -> dist-demo/, a static site you can host anywhere
```
With `EXPO_PUBLIC_DEMO=1`, supabase-js gets an in-browser `fetch` (`src/lib/demoFetch.ts`) that runs the same migrations, RLS and seed in PostgreSQL compiled to WebAssembly (PGlite). Data lives only in that browser tab and is reset on reload. Passwords in the demo use a simplified hash (demo-only, never for real accounts).

## Tests
```bash
npm test                    # DB tests (create their own DB picklematch_test)
npm run e2e                 # Playwright, iPhone 13 viewport; needs a running gateway + web, screenshots go to e2e/screens
npm run typecheck && npm run lint
```
The DB tests cover:
- a race for the last spot (only one wins; also 8 players for 3 spots);
- idempotent join and leave;
- private matches;
- confirmation permissions (a teammate cannot confirm, only the other team);
- blocked bypasses of the RPCs;
- the rating applied exactly once under repeated and concurrent confirmation;
- a correction with audit and a recalculation equivalent to the "correct history";
- clubs and tournaments (waitlist, fixed pairs, rotating partners).

## Demo flow (4 players)
1. Anna: **Založit zápas** (create match), doubles, rated, 4 spots.
2. Tomáš, Petra and Jakub join. Petra and Jakub race for the last spot and only one gets it.
3. After the start, Anna enters the score (e.g. `11:7, 9:11, 12:10`).
4. Petra (the opposing team) gets a notification and confirms. Every player's rating change appears in the match detail.
