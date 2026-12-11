-- Loose ends: a past day is "reviewed" once its leftovers were sorted out (done, re-planned or unplanned).
alter table public.days add column reviewed boolean not null default false;

-- Plans (→ due date) and active commitments (→ commit label) live on days: touch the tasks they add or drop.
-- Reviewing a day touches its tasks too, so the push can clear the overdue date of those left unplanned.
create or replace function public.days_touch_tasks() returns trigger
language plpgsql set search_path = '' as $$
declare
  old_plan uuid[] := '{}';
  old_commit uuid[] := '{}';
  new_commit uuid[] := case when new.status = 'committed' then new.committed_ids else '{}' end;
  reviewed uuid[] := '{}';
begin
  if tg_op = 'UPDATE' then
    old_plan := old.task_ids;
    old_commit := case when old.status = 'committed' then old.committed_ids else '{}' end;
    if new.reviewed and not old.reviewed then reviewed := new.task_ids; end if;
  end if;
  update public.tasks set updated_at = now()
  where user_id = new.user_id and id in (
    (select unnest(new.task_ids) except select unnest(old_plan))
    union (select unnest(old_plan) except select unnest(new.task_ids))
    union (select unnest(new_commit) except select unnest(old_commit))
    union (select unnest(old_commit) except select unnest(new_commit))
    union select unnest(reviewed)
  );
  return null;
end $$;
