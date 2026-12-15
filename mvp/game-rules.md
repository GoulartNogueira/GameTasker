# Game Rules

All numbers are **rule parameters**: constants in `src/game/rules.ts`, always read through `getRules()`, so upgrades/classes can change them later without touching game logic. Values marked ❓ are first guesses.

## Tasks
- Infinite subtask nesting. Only **leaf** tasks (no open children) have a size, can be committed and earn task XP.
- A parent's size is the **sum of points** of its open leaves.
- Parent auto-completes when all children are done → **quest bonus +20 XP** ❓ (cascades up).
- Priority = manual order among siblings (top = most important). New tasks go to the bottom.
- Committed tasks can't be deleted or split while committed.
- A done task without subtasks can be reopened: it takes back the XP it (and any parent it auto-completed) earned. Seals and streak stay.
- Title stays short; optional **notes** hold details (shown as a 📝 icon on the row, edited in the task sheet).
- Subtasks show their parent path; each segment opens that parent.

| Size | Meaning | Points | Base XP |
|---|---|---|---|
| S | ≤15 min | 1 | 10 |
| M | ≤1 h | 3 | 30 |
| L | >1 h | 8 | 80 |

L shows a hint: "Split me?" (adds subtasks).

## Daily loop
Day boundaries: America/Sao_Paulo.
```mermaid
stateDiagram-v2
    [*] --> Planning: before cutoff
    [*] --> Free: after cutoff
    Planning --> Committed: Commit (before cutoff)
    Planning --> Free: cutoff passes / skip
    Committed --> Sealed: all committed done (also "Done then" on a later day)
    Committed --> Broken: next commit, or all unfinished ones moved, while any undone
```

## Planning
- Any task can be planned for any day (today or later) and re-planned freely. Planning a parent plans all its open leaves.
- A task is planned for at most one day. Splitting a planned leaf passes the plan to the new subtask.
- A day's plan is a free list: add/remove tasks any time, even after committing.
- **Commit** = pick a subset of the plan (default: all, in order, within capacity). Only that subset is locked and promised; everything else planned is a side quest, with no special marking. Uncommitted tasks left undone just drop back to "Not planned".
- Main page: Today · Tomorrow · Later (collapsed) · Not planned. Plan page: calendar with points per day.

## Commitment
| Parameter | MVP value |
|---|---|
| capacity (max points/day) | 10 ❓ |
| commit window | from any time the day before, until 12:00 local on the day ❓ |
| commit multiplier | ×2 |
| seal bonus | +20 XP |
| streak multiplier | `1 + 0.1 × streak`, max 2.0 |

- Pick leaf tasks from the day's plan; points sum ≤ capacity.
- After committing, the picked list is locked. Any other task done that day is a "side quest" (base XP).
- Committed task done → base × commit multiplier. All done → seal bonus + streak +1.
- Every XP gain × streak multiplier (rounded).

## Unfinished commitment (no separate screen)
Committed tasks left undone show in **Overdue** (🔒) the next days, while that day stays open:
- **Done then** → completed on that day, gets committed XP; the last one seals it (forgot to tick).
- The day closes as **broken** (streak → 0, no XP loss, undone tasks to the **top** of their list) on the next commit (the commit sheet warns), or once all its undone tasks are moved/unplanned.

Skipped commitment: no penalty, no bonuses.

## Level
Level n → n+1 costs `100 × n` XP. Header always shows level, XP bar, streak 🔥.

## Progression (post-MVP)
- **Upgrades** raise parameters: capacity, commit multiplier, earlier-commit bonus, streak cap.
- **Classes** fit organization styles and unlock skills, e.g. weekly streak shield, drop a committed task.
- ❓ Currency for upgrades (gold, level unlocks, or both).
