# Tech

| Concern | Choice |
|---|---|
| App | Vite + React + TypeScript SPA, mobile-first, installable (web manifest) |
| UI | Tailwind v4 + shadcn/ui, lucide icons, sonner toasts, canvas-confetti |
| Ordering | @dnd-kit/sortable (drag handle, siblings only) |
| Backend | Supabase: Postgres + RLS, email OTP auth. No server code. |
| Tests | Vitest on pure game logic |

## Structure
- `src/game/rules.ts` — every game number; read via `getRules()`.
- `src/game/capture.ts` — parses quick-add shortcuts (dictionary + whole-word regex, accent-insensitive).
- `src/game/logic.ts` — pure rules (XP, streak, level, day phase, commit, complete, review). Actions return `Effects`.
- `src/hooks/useGame.ts` — applies `Effects` optimistically, persists them, resyncs on error.
- `src/lib/api.ts` — Supabase reads/writes.
- `supabase/migrations/` — schema + RLS.

## Data
```mermaid
erDiagram
  tasks ||--o{ tasks : parent_id
  tasks { uuid id; uuid parent_id; text title; text notes; text size; float position; timestamptz done_at; date done_day; text project; text_array tags; int priority }
  days { date day; text status; uuid_array task_ids; uuid_array committed_ids }
  xp_events { date day; int amount; text reason; uuid task_id }
  profiles { int streak }
```
- `days.task_ids` = the day's plan (editable); `days.committed_ids` = locked commitment, a subset picked at commit.
- `days.status`: planned → committed → sealed | broken; or skipped.
- Projects/tags are plain columns; their pick-lists are derived from tasks (no tables until they need own fields).
- XP is an append-only ledger; `xp_totals` view sums it.
- Day boundaries use `rules.timeZone` (America/Sao_Paulo).
- Writes are client-side, not transactional (acceptable for single user). Move actions to Postgres RPCs if multi-user/atomicity becomes needed.
