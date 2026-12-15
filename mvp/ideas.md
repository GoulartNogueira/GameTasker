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

## 4. Gamification — ✅ passive version shipped
See `game-rules.md` → Progression. Kept deliberately choice-free (ADHD-friendly). Tune perk levels and artifact chests after real use.

## 5. Better authentication
Email OTP is fine for one user. Add Google/Passkeys via Supabase Auth providers (config only, no code beyond a button). Passkeys fit the installed PWA best.

## 6. Android widget
- Pure PWAs **can't** create home-screen widgets today (Windows-only "PWA widgets" spec; not on Android).
- Options: (a) app shortcuts in `manifest.webmanifest` ("Add quest", "Today") — free, minutes of work; (b) wrap as TWA/Capacitor and write a native Glance widget reading the API (#2) — real effort; (c) a third-party widget app (e.g. KWGT) hitting the API.
- Recommend (a) now, (b) only if it proves needed.

## 7. Habitica integration
- Habitica API: push completions as "To-Do" scoring to earn Habitica rewards. Questionable value: two competing game economies. Consider only if the owner keeps a Habitica party/social reason.

## 8. Progression ideas (game-mechanic changes, not built)
Only add choices that change how the day is played, never menus of stats. Ordered by value ÷ effort.
- **Bigger promise, bigger chest**: committing above a threshold (e.g. ≥ 80% of capacity) upgrades the chest tier (more coins, earlier artifact). The commit decision is the only lever.
- **Streak decay instead of reset**: base rule `streakKeep = 0.5` for everyone (now an artifact); shields then only matter for long streaks.
- **Daily bounty**: one open task marked 💎 each morning (`roll(user + day)`), double coins if done today.
- **Drop a committed task**: spend coins to remove one committed task (1×/week), instead of breaking. Weakens commitment; keep expensive.
- **Coin sinks without choices**: cosmetic chest skins / header titles unlocked by total coins earned, not spent.
- **Achievements** with one-time coins (first seal, 7-day streak, 100 tasks), derived from the ledger.
- **Classes** (one choice at level 5, e.g. Knight: commit ×+0.5 / Ranger: side quests +50% XP). Only if the passive tracks feel flat.
- Rejected for now: skill trees, stat allocation, equipment slots, selling — too many decisions (tried and removed).
