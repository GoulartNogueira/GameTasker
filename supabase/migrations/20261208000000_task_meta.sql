-- Todoist-style organization: one project, many tags, priority (1 = highest, 4 = none).
-- Plain columns: the lists of projects/tags are derived from tasks; no extra tables until needed.
alter table public.tasks add column project text check (char_length(project) between 1 and 100);
alter table public.tasks add column tags text[] not null default '{}';
alter table public.tasks add column priority smallint not null default 4 check (priority between 1 and 4);
