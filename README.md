# QuestGuide

Gamified task app (MVP). Specs in [`mvp/`](mvp/).

## Setup
1. Create a Supabase project and run `supabase/migrations/*.sql` (SQL editor, or `supabase link && supabase db push`).
2. Supabase → Authentication → URL Configuration → Site URL = your deployed URL (e.g. `https://game-tasker.vercel.app`) so the email link opens the app.
   Optional: Authentication → Emails → "Magic link" template: add `{{ .Token }}` to also get a typed code.
3. Env vars: on Vercel, the Supabase integration's `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` are picked up automatically (redeploy after linking). Locally: `cp .env.example .env.local` and fill it in.
4. `npm install && npm run dev`

## Scripts
- `npm run dev` / `npm run build`
- `npm test` — game rule unit tests
- `npm run lint`
