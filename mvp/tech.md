# Tech

| Concern | Choice |
|---|---|
| App | Vite + React + TypeScript SPA, mobile-first, installable (web manifest) |
| UI | Tailwind v4 + shadcn/ui, lucide icons, sonner toasts, canvas-confetti |
| Ordering | @dnd-kit/sortable (drag handle, siblings only) |
| Backend | Supabase: Postgres + RLS, email OTP auth. Edge Functions (Deno): `game` (XP), `todoist` (sync). |
| Tests | Vitest on pure game logic |

## Code style
All code is written and maintained by AI. Comments only for what the code can't say: why, rules, races, non-obvious constraints. Never restate the code.

## Structure
- `src/game/rules.ts` — every game number; read via `getRules({ level, seals })` (`playerRules(state)`).
- `src/game/progression.ts` — level perks and artifacts (passive, derived from the ledger).
- `src/game/capture.ts` — parses quick-add shortcuts (dictionary + whole-word regex, accent-insensitive).
- `src/game/logic.ts` — pure rules (XP, streak, level, day phase, commit, complete, uncomplete, review). Actions return `Effects`. Imported by the edge functions too (imports keep `.ts` extensions for Deno).
- `src/components/Block.tsx` — `Block` (titled card: every list section — Overdue, a day, Later, Not planned…) and `Page` (one column on phones, two from tablet width).
- `src/hooks/useGame.ts` — applies `Effects` optimistically, persists them, resyncs on error; Todoist pull on load/focus, push after writes.
- `src/lib/api.ts` — Supabase reads/writes and function calls.
- `supabase/functions/game` — complete / uncomplete / review / buyShield on the server; the only writer of XP, coins and streak.
- `supabase/functions/todoist` — OAuth, push, pull, webhook. Mapping in `_shared/mapping.ts`.
- `supabase/migrations/` — schema + RLS.

## Data
```mermaid
erDiagram
  tasks ||--o{ tasks : parent_id
  tasks { uuid id; uuid parent_id; text title; text notes; text size; float position; timestamptz done_at; date done_day; text project; text_array tags; int priority; text todoist_id; jsonb todoist; timestamptz updated_at; timestamptz synced_at }
  days { date day; text status; uuid_array task_ids; uuid_array committed_ids }
  xp_events { date day; int amount; int coins; text reason; uuid task_id }
  profiles { int streak }
```
- `days.task_ids` = the day's plan (editable); `days.committed_ids` = locked commitment, a subset picked at commit.
- `days.status`: planned → committed → sealed | broken; or skipped.
- Projects/tags are plain columns; their pick-lists are derived from tasks (no tables until they need own fields).
- Coins ride on the same ledger (`xp_events.coins`). `xp_totals` also counts `seals` (artifact drops) and `shields` (`shield_buy` − `shield` rows): progression needs no table of its own.
- XP is an append-only ledger written only by the server (`apply_effects` RPC, atomic); `xp_totals` view sums it. Un-complete adds negative `uncomplete` rows.
- Day boundaries use `rules.timeZone` (America/Sao_Paulo).
- Task/plan writes are client-side, not transactional (acceptable for single user); XP-earning actions go through the `game` function.

## Todoist sync
Good enough, not perfect: anything missed is caught by the next pull or push.
- **Push** (after local writes, debounced; after load): every task with `todoist_pending` (new, or `updated_at > synced_at`) → Todoist Sync API commands, diffed against `tasks.todoist` (last known Todoist state). New items use the task id as command uuid, so retries never duplicate. Deletions queue in `todoist_deletions` (trigger).
- **Pull** (app load/focus, webhook): incremental `/sync` with the stored `sync_token`. A locally pending task wins. Completions run the game rules (XP, quest bonus, seal) on Todoist's completion day.
- **Webhook** = "go pull, then push"; its payload is ignored (can be late or out of order). HMAC-checked; always answers 200 so Todoist never retries.
- **One sync at a time per user** (lease `busy_until`): push and pull never interleave, else a pull between Todoist adding an item and push saving its id imports it twice. A sync asked for meanwhile sets `sync_again`, and the running one does another pull + push round.
- **Todoist 429**: the lease is held until `retry_after`, so nothing calls Todoist until then.
- `updated_at` moves on local changes to synced fields (trigger); writes by the sync set `synced_at` instead.
- Mapping: title/notes ↔ content/description; project ↔ personal project (none ↔ Inbox); tags ↔ labels; size ↔ label `S`/`M`/`L`; active commitment → label `commit` (one way); planned day ↔ due date (date only; recurring dates never sent; an overdue date isn't cleared); p1 = p1 (the API stores it as `priority: 4`).
- Not synced: shared/workspace projects, sections, order, completed history. Completing a recurring item in Todoist earns no XP.
