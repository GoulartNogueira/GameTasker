# Game Rules

All numbers are **rule parameters**: constants in `src/game/rules.ts`, always read through `getRules(build)`, so skills, stats and gear change them without touching game logic. Values marked ❓ are first guesses.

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
- Every XP gain × streak multiplier × XP multiplier (rounded).

## Review (next app open)
For each committed task left undone from a previous day, user answers:
- **Done** → completed on that day, gets committed XP (forgot to tick).
- **Not done** → goes to the **top** of its sibling list.
Then the day resolves: all done = sealed, else broken (streak → 0, no XP loss).

Skipped commitment: no penalty, no bonuses.

## Level
Level n → n+1 costs `100 × n` XP. Header always shows level, XP bar, streak 🔥.

## Progression (experimental)
Catalog and validation in `src/game/progression.ts`; `getRules(build)` folds the player's build into the rules, on client and server alike. **Everything is reversible** for balance testing: unlearn, respec, sell at full refund (`sellRefund = 1`).

```mermaid
flowchart LR
  L[Level up] -->|+1 point| P[Skill points]
  P --> S[Stats]
  P --> K[Skill tree]
  T[Task done] -->|coins| C[Coins]
  Q[Commitment sealed] -->|chest coins| C
  C --> Shop --> G[Gear] -->|adds| S
  Shop --> X[Streak Shield]
  S --> R[getRules]
  K --> R
```

### Skill points
One per level above 1 (`level − 1 + bonusPoints`). Spent on stat points or skill ranks, 1 point each.

### Stats (max 10 points each; gear adds on top)
| Stat | Per point |
|---|---|
| 🧠 Focus | +3% XP |
| 🍀 Luck | +8% coins |
| 🛡️ Grit | +1 daily capacity |
| ⚡ Drive | +0.1 commit multiplier |

### Skill tree (a child needs ≥1 rank in its parent)
| Branch | Skill (per rank, max) |
|---|---|
| ⛓️ Oath | Iron Oath +0.25 commit mult (4) → Golden Seal +10 seal XP (3), Broad Shoulders +2 capacity (3) → Night Owl +1 h commit cutoff (3) |
| 🔥 Flame | Kindling +0.02 streak step (3) → Bonfire +0.25 streak cap (4) → Phoenix +5% XP (2) |
| 🗺️ Explorer | Cartographer +10 quest XP (3) → Small Wins +4 XP on S (3), Big Game +20 XP on L (3) |
| 💰 Fortune | Deep Pockets +15% coins (3) → Chest Master +50% chest coins (2), Haggler −10% prices (2, prices ≥ ×0.5) |

### Coins ❓
- **Task**: `size coins (S 2 / M 5 / L 12) × priority (p1 ×2, p2 ×1.5, p3 ×1.25, p4 ×1) × roll 0.5–1.5 × coin multiplier`, min 1. Quest (parent auto-complete): +5.
- **Chest** (seal): `(10 + base coins of every committed task) × roll 0.75–1.25 × chest mult × coin mult`. Bigger/more important commitments → bigger chest.
- The roll is a hash of `task id + day` (chest: day), so client and server agree and re-completing the same day can't re-roll.
- Un-complete takes back the coins too (balance may go negative if they were spent).

### Shop
- **Gear**: 4 slots (head, body, weapon, trinket), 3 tiers each (40–800 🪙), adds stats while equipped.
- **Streak Shield** (150 🪙, stack 3): used up automatically when a commitment breaks with streak > 0; the streak stays. Scarce on purpose: it weakens the pre-commitment bet.
