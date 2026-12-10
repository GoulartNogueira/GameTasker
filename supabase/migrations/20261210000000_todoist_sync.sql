-- Server-side XP + two-way Todoist sync.

-- ---------- XP is written only by the server (edge functions) ----------
drop policy "own xp insert" on public.xp_events;
alter table public.xp_events drop constraint xp_events_reason_check;
alter table public.xp_events add constraint xp_events_reason_check
  check (reason in ('task', 'quest', 'seal', 'uncomplete'));

-- Persists a game action's Effects atomically. A completion of an already-done task
-- (or reopening an open one) aborts everything, so XP can't be earned twice by racing writers.
create function public.apply_effects(uid uuid, fx jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  p jsonb;
  patch jsonb;
begin
  for p in select * from jsonb_array_elements(coalesce(fx->'taskPatches', '[]')) loop
    patch := p->'patch';
    update public.tasks set
      done_at = case when patch ? 'done_at' then (patch->>'done_at')::timestamptz else done_at end,
      done_day = case when patch ? 'done_day' then (patch->>'done_day')::date else done_day end,
      position = case when patch ? 'position' then (patch->>'position')::double precision else position end
    where id = (p->>'id')::uuid and user_id = uid
      and (not patch ? 'done_at' or (done_at is null) = (patch->>'done_at' is not null));
    if not found then raise exception 'stale task %', p->>'id'; end if;
  end loop;

  insert into public.xp_events (user_id, day, amount, reason, task_id)
  select uid, (e->>'day')::date, (e->>'amount')::int, e->>'reason', (e->>'task_id')::uuid
  from jsonb_array_elements(coalesce(fx->'xp', '[]')) e;

  if fx ? 'day' then
    insert into public.days (user_id, day, status, task_ids, committed_ids)
    values (uid, (fx->'day'->>'day')::date, fx->'day'->>'status',
      array(select jsonb_array_elements_text(fx->'day'->'task_ids'))::uuid[],
      array(select jsonb_array_elements_text(fx->'day'->'committed_ids'))::uuid[])
    on conflict (user_id, day) do update
      set status = excluded.status, task_ids = excluded.task_ids, committed_ids = excluded.committed_ids;
  end if;

  if fx ? 'streak' then
    insert into public.profiles (user_id, streak) values (uid, (fx->>'streak')::int)
    on conflict (user_id) do update set streak = excluded.streak;
  end if;
end $$;
revoke execute on function public.apply_effects from public, anon, authenticated;

-- ---------- Todoist link per task ----------
alter table public.tasks
  add column todoist_id text,
  -- Last known state of the Todoist item; pushes send only what differs from it.
  add column todoist jsonb,
  add column updated_at timestamptz not null default now(),
  add column synced_at timestamptz;
-- Needs a push: new open task, or changed since the last sync.
alter table public.tasks add column todoist_pending boolean generated always as (
  (todoist_id is null and done_at is null) or (todoist_id is not null and (synced_at is null or updated_at > synced_at))
) stored;
create unique index tasks_todoist_idx on public.tasks (user_id, todoist_id);

-- updated_at = last local change: moves only when a synced field changes, and not on writes made by the
-- sync itself (those set synced_at).
create function public.tasks_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.synced_at is distinct from old.synced_at then
    return new;
  end if;
  if (new.title, new.notes, new.parent_id, new.project, new.tags, new.priority, new.size, new.done_at)
     is distinct from (old.title, old.notes, old.parent_id, old.project, old.tags, old.priority, old.size, old.done_at) then
    new.updated_at = now();
  end if;
  return new;
end $$;
create trigger tasks_touch before update on public.tasks for each row execute function public.tasks_touch();

-- Plans (→ due date) and active commitments (→ commit label) live on days: touch the tasks they add or drop.
create function public.days_touch_tasks() returns trigger
language plpgsql set search_path = '' as $$
declare
  old_plan uuid[] := '{}';
  old_commit uuid[] := '{}';
  new_commit uuid[] := case when new.status = 'committed' then new.committed_ids else '{}' end;
begin
  if tg_op = 'UPDATE' then
    old_plan := old.task_ids;
    old_commit := case when old.status = 'committed' then old.committed_ids else '{}' end;
  end if;
  update public.tasks set updated_at = now()
  where user_id = new.user_id and id in (
    (select unnest(new.task_ids) except select unnest(old_plan))
    union (select unnest(old_plan) except select unnest(new.task_ids))
    union (select unnest(new_commit) except select unnest(old_commit))
    union (select unnest(old_commit) except select unnest(new_commit))
  );
  return null;
end $$;
create trigger days_touch_tasks after insert or update on public.days for each row execute function public.days_touch_tasks();

-- Deleted linked tasks, waiting to be deleted in Todoist.
create table public.todoist_deletions (
  user_id uuid not null references auth.users on delete cascade,
  todoist_id text not null,
  primary key (user_id, todoist_id)
);
alter table public.todoist_deletions enable row level security; -- server only

create function public.tasks_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.todoist_deletions values (old.user_id, old.todoist_id) on conflict do nothing;
  return null;
end $$;
create trigger tasks_deleted after delete on public.tasks
  for each row when (old.todoist_id is not null) execute function public.tasks_deleted();

-- ---------- Todoist account (tokens: server only, no client policies) ----------
create table public.todoist_accounts (
  user_id uuid primary key references auth.users on delete cascade,
  todoist_user_id text not null unique,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  sync_token text not null default '*',
  -- Personal projects, id -> name; the inbox maps to "no project".
  projects jsonb not null default '{}',
  inbox_id text,
  -- Lease so overlapping pulls (load + webhook) don't apply the same changes twice.
  pulling_until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.todoist_accounts enable row level security;
