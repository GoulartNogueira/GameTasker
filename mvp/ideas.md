# Ideas (not implemented)

Backlog with a suggested approach for each. Ordered by value ÷ effort, highest first.

## 1. Daily notification
"Nothing committed yet" (before cutoff) and "N committed left" (evening).
- PWA Web Push: Service Worker + VAPID; Supabase `pg_cron` → Edge Function sends push. Works on Android/desktop; iOS only for installed PWAs (16.4+).
- Store `push_subscriptions` per user. Schedule in `rules.timeZone`.

## 2. Chest keyholes (commitment progress)
The commit chest (`Celebrations.tsx`) gets one keyhole per committed task; each completed committed task unlocks its keyhole, and the last one opens the chest.
- Keyhole size = task size (S/M/L), color = priority (`PRIORITY_COLOR`). Data is already passed: `Celebration.commit.keys`.
- Show the chest small inside `CommitGroup` with filled/empty keyholes, and play a "key turns" animation + click sound (`sfx`) on each committed completion, instead of only the +XP chip.

## 3. API (CRUD tasks programmatically)
- Already exists: Supabase PostgREST + RLS. Missing piece is auth for scripts: personal API tokens.
- Simplest: an Edge Function `/api/tasks` that checks a hashed token from `api_tokens` and uses the service role, scoped to that user. Keeps game logic consistency if completions go through it (port `completeTask` or move actions to Postgres RPCs — see `tech.md`).
- Prerequisite for Telegram bot, Habitica sync, widget.

## 4. Gamification: skill tree / stats
Points earned per level (or gold from XP) spent on upgrades. `rules.ts` already reads through `getRules()` — upgrades just override parameters.
- Candidates: commit multiplier +0.5, capacity +2, streak cap +0.5, **forgiving streak** (seal at ≥80% done), **undo commit** (1×/week), extra review grace day.
- Data: `upgrades(user_id, key, level)`; `getRules(upgrades)` folds them in. Keep a respec option — ADHD-friendly, no regret.
- Caution: "undo commit" and "forgiving streak" weaken the core pre-commitment bet; make them scarce (charges), not permanent.

## 5. Better authentication
Email OTP is fine for one user. Add Google/Passkeys via Supabase Auth providers (config only, no code beyond a button). Passkeys fit the installed PWA best.

## 6. Android widget
- Pure PWAs **can't** create home-screen widgets today (Windows-only "PWA widgets" spec; not on Android).
- Options: (a) app shortcuts in `manifest.webmanifest` ("Add quest", "Today") — free, minutes of work; (b) wrap as TWA/Capacitor and write a native Glance widget reading the API (#2) — real effort; (c) a third-party widget app (e.g. KWGT) hitting the API.
- Recommend (a) now, (b) only if it proves needed.

## 7. Habitica integration
- Habitica API: push completions as "To-Do" scoring to earn Habitica rewards. Questionable value: two competing game economies. Consider only if the owner keeps a Habitica party/social reason.
