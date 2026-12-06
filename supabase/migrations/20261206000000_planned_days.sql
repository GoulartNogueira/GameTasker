-- Allow editable plans for any day (committed = locked).
alter table public.days drop constraint days_status_check;
alter table public.days add constraint days_status_check
  check (status in ('planned', 'committed', 'skipped', 'sealed', 'broken'));
