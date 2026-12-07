# Game Rules

All numbers are **rule parameters**: constants in `src/game/rules.ts`, always read through `getRules()`, so upgrades/classes can change them later without touching game logic. Values marked ❓ are first guesses.

## Tasks
- Infinite subtask nesting. Only **leaf** tasks (no open children) have a size, can be committed and earn task XP.
- A parent's size is the **sum of points** of its open leaves.
- Parent auto-completes when all children are done → **quest bonus +20 XP** ❓ (cascades up).
- Priority = manual order among siblings (top = most important). New tasks go to the bottom.
- Committed tasks can't be deleted or split while committed.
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
    [*] --> Review: previous day has unresolved commitments
    [*] --> Planning: nothing to review (before cutoff, or committed the day before)
    [*] --> Free: nothing to review (after cutoff)
    Review --> Planning
    Planning --> Committed: Commit (before cutoff)
    Planning --> Free: cutoff passes / skip
    Committed --> Sealed: all committed done
    Committed --> Broken: resolved in Review with any not done
```

## Planning
- Any task can be planned for any day (today or later) and re-planned freely. Planning a parent plans all its open leaves.
- A task is planned for at most one day. Splitting a planned leaf passes the plan to the new subtask.
- A plan becomes a **commitment** only when the user commits it (within the commit window). Committed tasks are locked.
- **Optional tasks**: a day can also hold optional tasks. They are never committed, don't count toward capacity, earn base XP (side quest) and are simply unplanned if left undone. Any planned task can be toggled optional before commit; anything added to an already committed/skipped day is optional.
- Main page: Today · Tomorrow · Later (collapsed) · Not planned. Plan page: calendar with points per day.

## Commitment
| Parameter | MVP value |
|---|---|
| capacity (max points/day) | 10 ❓ |
| commit window | from any time the day before, until 12:00 local on the day ❓ |
| commit multiplier | ×2 |
| seal bonus | +20 XP |
| streak multiplier | `1 + 0.1 × streak`, max 2.0 |

- Pick leaf tasks for today; points sum ≤ capacity.
- After committing, the list is locked. Other tasks done that day are "side quests" (base XP).
- Committed task done → base × commit multiplier. All done → seal bonus + streak +1.
- Every XP gain × streak multiplier (rounded).

## Review (next app open)
For each committed task left undone from a previous day, user answers:
- **Done** → completed on that day, gets committed XP (forgot to tick).
- **Not done** → goes to the **top** of its sibling list.
Then the day resolves: all done = sealed, else broken (streak → 0, no XP loss).

Skipped commitment: no penalty, no bonuses.

## Level
Level n → n+1 costs `100 × n` XP. Header always shows level, XP bar, streak 🔥.

## Progression (post-MVP)
- **Upgrades** raise parameters: capacity, commit multiplier, earlier-commit bonus, streak cap.
- **Classes** fit organization styles and unlock skills, e.g. weekly streak shield, drop a committed task.
- ❓ Currency for upgrades (gold, level unlocks, or both).
