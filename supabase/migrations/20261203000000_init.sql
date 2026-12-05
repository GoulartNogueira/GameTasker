-- QuestGuide MVP schema. Every row belongs to auth.uid(); RLS enforces it.

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  parent_id uuid references public.tasks on delete cascade,
  title text not null check (char_length(title) between 1 and 500),
  size text check (size in ('S', 'M', 'L')),
  position double precision not null default 0,
  done_at timestamptz,
  done_day date,
  created_at timestamptz not null default now()
);
create index tasks_user_parent_idx on public.tasks (user_id, parent_id);

create table public.days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  status text not null check (status in ('committed', 'skipped', 'sealed', 'broken')),
  task_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Append-only XP ledger (total = sum).
create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  amount integer not null,
  reason text not null check (reason in ('task', 'quest', 'seal')),
  task_id uuid references public.tasks on delete set null,
  created_at timestamptz not null default now()
);
create index xp_events_user_idx on public.xp_events (user_id);
create index xp_events_task_idx on public.xp_events (task_id);

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  streak integer not null default 0
);

create view public.xp_totals with (security_invoker = true) as
  select user_id, coalesce(sum(amount), 0)::integer as xp from public.xp_events group by user_id;

alter table public.tasks enable row level security;
alter table public.days enable row level security;
alter table public.xp_events enable row level security;
alter table public.profiles enable row level security;

create policy "own tasks" on public.tasks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own days" on public.days for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own xp read" on public.xp_events for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own xp insert" on public.xp_events for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
