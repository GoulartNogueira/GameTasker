-- Progression: coins ride on the XP ledger. Seals (artifact drops) and Streak Shields are counted from it too.

alter table public.xp_events add column coins integer not null default 0;
alter table public.xp_events drop constraint xp_events_reason_check;
alter table public.xp_events add constraint xp_events_reason_check
  check (reason in ('task', 'quest', 'seal', 'uncomplete', 'shield_buy', 'shield'));

create or replace view public.xp_totals with (security_invoker = true) as
  select user_id,
    coalesce(sum(amount), 0)::integer as xp,
    coalesce(sum(coins), 0)::integer as coins,
    (count(*) filter (where reason = 'seal'))::integer as seals,
    (count(*) filter (where reason = 'shield_buy') - count(*) filter (where reason = 'shield'))::integer as shields
  from public.xp_events group by user_id;

create or replace function public.apply_effects(uid uuid, fx jsonb) returns void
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

  insert into public.xp_events (user_id, day, amount, reason, task_id, coins)
  select uid, (e->>'day')::date, (e->>'amount')::int, e->>'reason', (e->>'task_id')::uuid, coalesce((e->>'coins')::int, 0)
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

  -- A purchase can't take coins below zero (two purchases racing). Un-completing may: coins already spent.
  if exists (select 1 from jsonb_array_elements(coalesce(fx->'xp', '[]')) e where e->>'reason' = 'shield_buy')
     and (select coalesce(sum(coins), 0) from public.xp_events where user_id = uid) < 0 then
    raise exception 'not enough coins';
  end if;
end $$;
revoke execute on function public.apply_effects from public, anon, authenticated;
