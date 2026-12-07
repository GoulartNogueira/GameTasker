-- Task notes (details kept out of the title) and optional (uncommitted) tasks per day.
alter table public.tasks add column notes text check (char_length(notes) <= 10000);
alter table public.days add column optional_ids uuid[] not null default '{}';
