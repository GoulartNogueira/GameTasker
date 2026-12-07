# Ideas (not implemented)

Backlog with a suggested approach for each. Ordered by value ÷ effort, highest first.

## 1. Daily notification
"Nothing committed yet" (before cutoff) and "N committed left" (evening).
- PWA Web Push: Service Worker + VAPID; Supabase `pg_cron` → Edge Function sends push. Works on Android/desktop; iOS only for installed PWAs (16.4+).
- Store `push_subscriptions` per user. Schedule in `rules.timeZone`.

## 2. API (CRUD tasks programmatically)
- Already exists: Supabase PostgREST + RLS. Missing piece is auth for scripts: personal API tokens.
- Simplest: an Edge Function `/api/tasks` that checks a hashed token from `api_tokens` and uses the service role, scoped to that user. Keeps game logic consistency if completions go through it (port `completeTask` or move actions to Postgres RPCs — see `tech.md`).
- Prerequisite for Telegram bot, Todoist/Habitica sync, widget.

## 3. Gamification: skill tree / stats
Points earned per level (or gold from XP) spent on upgrades. `rules.ts` already reads through `getRules()` — upgrades just override parameters.
- Candidates: commit multiplier +0.5, capacity +2, streak cap +0.5, **forgiving streak** (seal at ≥80% done), **undo commit** (1×/week), extra review grace day.
- Data: `upgrades(user_id, key, level)`; `getRules(upgrades)` folds them in. Keep a respec option — ADHD-friendly, no regret.
- Caution: "undo commit" and "forgiving streak" weaken the core pre-commitment bet; make them scarce (charges), not permanent.

## 4. Better authentication
Email OTP is fine for one user. Add Google/Passkeys via Supabase Auth providers (config only, no code beyond a button). Passkeys fit the installed PWA best.

## 5. Android widget
- Pure PWAs **can't** create home-screen widgets today (Windows-only "PWA widgets" spec; not on Android).
- Options: (a) app shortcuts in `manifest.webmanifest` ("Add quest", "Today") — free, minutes of work; (b) wrap as TWA/Capacitor and write a native Glance widget reading the API (#2) — real effort; (c) a third-party widget app (e.g. KWGT) hitting the API.
- Recommend (a) now, (b) only if it proves needed.

## 6. Todoist integration
- One-way import first (Todoist REST v2: tasks + `parent_id` → subtasks; priority → order). Two-way sync is costly (conflicts, IDs mapping).
- Needs `external_id`/`source` columns on `tasks` and an Edge Function with the user's Todoist token.

## 7. Habitica integration
- Habitica API: push completions as "To-Do" scoring to earn Habitica rewards. Questionable value: two competing game economies. Consider only if the owner keeps a Habitica party/social reason.
