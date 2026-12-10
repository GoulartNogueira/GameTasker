-- One sync (pull or push) at a time per user; a sync requested meanwhile runs as one more round.
alter table public.todoist_accounts rename column pulling_until to busy_until;
alter table public.todoist_accounts add column sync_again boolean not null default false;

-- One-off repair: a webhook pull that ran between push adding an item and saving its id imported
-- the item again as a new task (a "twin"). Merge each twin into its original: the original takes the
-- twin's Todoist link and children, the twin goes away (unlinked first, so Todoist keeps the item).
create temporary table twins on commit drop as
select o.id as original, t.id as twin, t.todoist_id, t.todoist
from public.tasks o
join public.tasks t on t.user_id = o.user_id and t.title = o.title and t.id <> o.id
  and t.todoist_id is not null and t.done_at is null and t.created_at > o.created_at
where o.todoist_id is null and o.done_at is null
  and (select count(*) from public.tasks x where x.user_id = o.user_id and x.title = o.title
       and x.id <> o.id and x.todoist_id is not null and x.done_at is null) = 1;

update public.tasks t set todoist_id = null, synced_at = now() from twins w where t.id = w.twin;
update public.tasks t set parent_id = w.original from twins w where t.parent_id = w.twin;
update public.days d set
  task_ids = array(select x from unnest(d.task_ids) x where x not in (select twin from twins)),
  committed_ids = array(select x from unnest(d.committed_ids) x where x not in (select twin from twins))
where d.task_ids && array(select twin from twins);
delete from public.tasks t using twins w where t.id = w.twin;
-- synced_at null: the next push sends only what differs from the Todoist snapshot (sizes, dates).
update public.tasks t set todoist_id = w.todoist_id, todoist = w.todoist, synced_at = null from twins w where t.id = w.original;
