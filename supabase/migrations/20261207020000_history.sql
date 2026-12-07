-- History is permanent: tasks are soft-deleted (deleted_at) so past plans, commitments and done work stay intact.
alter table public.tasks add column deleted_at timestamptz;
create index tasks_user_done_day_idx on public.tasks (user_id, done_day) where done_day is not null;
