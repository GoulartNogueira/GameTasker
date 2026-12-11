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

## 4. Gamification: skill tree / stats — ✅ experimental version shipped
See `game-rules.md` → Progression. Next steps once balance is known:
- Remove free respec/full refund: respec costs coins (or a "Respec Scroll"), selling refunds 50%.
- Cap gear stats per tier so stats can't trivialise capacity.

## 5. Better authentication
Email OTP is fine for one user. Add Google/Passkeys via Supabase Auth providers (config only, no code beyond a button). Passkeys fit the installed PWA best.

## 6. Android widget
- Pure PWAs **can't** create home-screen widgets today (Windows-only "PWA widgets" spec; not on Android).
- Options: (a) app shortcuts in `manifest.webmanifest` ("Add quest", "Today") — free, minutes of work; (b) wrap as TWA/Capacitor and write a native Glance widget reading the API (#2) — real effort; (c) a third-party widget app (e.g. KWGT) hitting the API.
- Recommend (a) now, (b) only if it proves needed.

## 7. Habitica integration
- Habitica API: push completions as "To-Do" scoring to earn Habitica rewards. Questionable value: two competing game economies. Consider only if the owner keeps a Habitica party/social reason.

## 8. More progression (follow-ups to #4)
Ordered by value ÷ effort.
- **Potions** (consumables with a duration): "XP Elixir" ×1.5 XP until end of day; "Capacity Tonic" +3 capacity for the next commitment. Needs `build.effects: {key, until}` read by `getRules(build, today)`.
- **Classes** at level 5 (pick one, switchable for a fee): *Knight* (commit ×+0.5, no side-quest XP bonus), *Ranger* (side quests +50% XP), *Merchant* (coins +30%), *Monk* (streak cap +0.5). A class = a free hidden skill rank set.
- **Achievements** with one-time coin rewards: first seal, 7-day streak, 100 tasks, all priorities cleared, L task finished before noon. Derived from the ledger; store claimed keys in `build.achievements`.
- **Cosmetics**: header title ("the Relentless"), chest skins, XP bar colors. Pure coin sink, no balance risk.
- **Daily bounty**: one random open task marked 💎 each morning: +100% coins when done today. Roll with `roll(user + day)`.
- **Set bonuses**: equipping a full tier (e.g. all Dragon gear) unlocks a perk.
- **Item rarity / loot drops**: chests may drop gear (rarity from `roll(chest:day)`), selling duplicates for coins.
- **Coin decay / taxes** only if inflation shows up in testing.
