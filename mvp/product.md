# QuestGuide — Product
Gamified webapp for tasks. Single user (owner has ADHD).

## Why
- Todo apps → wall of overdue tasks → abandoned. Habitica → engaging, then stale. Obsidian/Tasker+Todoist → too much setup, never opened.
- Works for owner: instant gratification, visible progress, game feel.
- Core bet: pre-commitment. Commit to today's plan in the morning → big bonus for keeping it.

## Principles
1. Open → see today → act. Under 5s, no navigation.
2. Capture in under 10s (title + size, nothing else required).
3. No shame: no "overdue" labels, no red counters.
4. Every completion gives instant feedback (XP popup + animation).
5. Game rules are data, not code: every parameter is upgradeable later.

## MVP
In: tasks with infinite subtasks, manual priority (ordering), morning commitment, review of yesterday, XP/levels/streak.
History: nothing is ever lost. Deleting a task is a soft delete; the Plan calendar shows past days as a green heatmap of done points with committed kept/total (e.g. 4/7), and a read-only log per day.
Out: projects/tags, AI, Telegram, Habitica, story, habit tracking, dashboards, recurring tasks, notifications, upgrades/classes.

## Roadmap
1. MVP (this doc set)
2. Progression: upgrades + classes (see `game-rules.md`)
3. Telegram bot: `/today`, `/add`, `/done`, morning commit reminder
4. AI: split tasks into subtasks, suggest daily commitment
5. Projects/tags, evening check-in + habit tracking, story chapters
