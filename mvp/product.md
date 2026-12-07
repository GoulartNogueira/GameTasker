# QuestGuide — Product
Gamified webapp for tasks. Single user (owner has ADHD).

## Why
- Todo apps → wall of overdue tasks → abandoned. Habitica → engaging, then stale. Obsidian/Tasker+Todoist → too much setup, never opened.
- Works for owner: instant gratification, visible progress, game feel.
- Core bet: pre-commitment. Commit to today's plan in the morning → big bonus for keeping it.

## Principles
1. Open → see today → act. Under 5s, no navigation.
2. Capture in under 10s from anywhere: one always-visible + button (or `q`), title only (size defaults to M). Todoist-style shortcuts in the title: `hoje/today`, `amanhã/tomorrow`, weekdays, `24/12`, `pequeno/small`·`grande/large`, `p1`–`p4`, `#project`, `@tag`. Matches show as dismissable highlights.
3. Ownership: you are the protagonist of your life. Show the truth — kept and broken promises alike — and call you to act on it (Duolingo-style nudges are fine).
4. Every completion gives instant feedback (XP popup + animation).
5. Game rules are data, not code: every parameter is upgradeable later.
6. Calm UI: organize without overwhelming. Show only what helps act now; details appear on demand (focus, tap), never by default. Empty metadata takes no space. One accent per signal (e.g. priority = colored checkbox, not a badge).
7. Don't reinvent the wheel: follow best practices, prefer existing libraries/components (shadcn, date-fns, …) over custom code.

## MVP
In: tasks with infinite subtasks, manual ordering, morning commitment, review of yesterday, XP/levels/streak. Light organization: one project, tags and priority (P1–P4) per task; visual only (no game effect, no filters yet).
History: done tasks and past plans/commitments are kept. The Plan calendar (month view) shows past days as a green heatmap of done points with committed kept/total (e.g. 4/7), and a read-only log per day.
Out: project/tag views & filters, AI, Telegram, Habitica, story, habit tracking, dashboards, recurring tasks, notifications, upgrades/classes.

## Roadmap
1. MVP (this doc set)
2. Progression: upgrades + classes (see `game-rules.md`)
3. Telegram bot: `/today`, `/add`, `/done`, morning commit reminder
4. AI: split tasks into subtasks, suggest daily commitment
5. Project/tag views, evening check-in + habit tracking, story chapters
