# QuestGuide

Gamified task app (MVP). Specs in [`mvp/`](mvp/).

## Setup
1. Create a Supabase project, then `supabase link && supabase db push` (migrations) and `supabase functions deploy` (XP is computed by the `game` function).
2. Supabase → Authentication → Email templates → "Magic Link": include `{{ .Token }}` so emails contain a code.
3. `cp .env.example .env.local` and fill in the project URL and publishable key.
4. `npm install && npm run dev`

## Todoist sync (optional)
1. Create an app in the [Todoist App Management Console](https://app.todoist.com/app/settings/integrations/app-management):
   - OAuth redirect URL: `https://<project-ref>.supabase.co/functions/v1/todoist/connect`
   - Webhook callback URL: `https://<project-ref>.supabase.co/functions/v1/todoist/webhook`, events `item:*` and `project:*`; activate webhooks.
2. `cp supabase/functions/.env.example supabase/functions/.env`, fill it in, then `supabase secrets set --env-file supabase/functions/.env`.
3. In the app: **Connect Todoist** (bottom of the Quests page). The first sync imports open tasks from your personal projects and pushes QuestGuide's open tasks.

Labels `S`, `M`, `L` (size) and `commit` (today's commitment, set by QuestGuide only) are reserved.

## Scripts
- `npm run dev` / `npm run build`
- `npm test` — game rule and Todoist mapping unit tests
- `npm run lint`
