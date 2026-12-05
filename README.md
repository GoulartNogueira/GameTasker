# QuestGuide

Gamified task app (MVP). Specs in [`mvp/`](mvp/).

## Setup
1. Create a Supabase project and run `supabase/migrations/*.sql` (SQL editor, or `supabase link && supabase db push`).
2. Supabase → Authentication → Email templates → "Magic Link": include `{{ .Token }}` so emails contain a code.
3. `cp .env.example .env.local` and fill in the project URL and publishable key.
4. `npm install && npm run dev`

## Scripts
- `npm run dev` / `npm run build`
- `npm test` — game rule unit tests
- `npm run lint`
