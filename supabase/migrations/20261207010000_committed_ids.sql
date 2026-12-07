-- A day is a plan (task_ids, always editable) plus a locked commitment (committed_ids ⊆ task_ids).
-- Replaces optional_ids: anything planned but not committed is a side quest.
alter table public.days add column committed_ids uuid[] not null default '{}';
update public.days set committed_ids = task_ids where status in ('committed', 'sealed', 'broken');
update public.days set task_ids = task_ids || array(select x from unnest(optional_ids) x where x <> all (task_ids));
alter table public.days drop column optional_ids;
