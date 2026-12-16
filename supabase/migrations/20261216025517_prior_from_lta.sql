-- Typical-week pattern calibrated from LTA "Passenger Volume by Bus Stops" (official, monthly, last 3 months).
-- Woodlands Checkpoint stops: 46101 = boarding towards JB (SG -> JB), 46109 = arriving from JB (JB -> SG).
-- The data sets the timing (which hours are busy); peak heights stay at known levels, because queues grow much
-- faster than passenger counts once a checkpoint nears capacity. LTA splits only weekday/weekend, so the
-- Friday / Sunday / Monday effects are applied on top. Holidays are already mapped to Sunday by effective_dow().

create table if not exists prior_shape (
  direction text not null check (direction in ('sg_to_jb', 'jb_to_sg')),
  day_type text not null check (day_type in ('weekday', 'weekend')),
  hour int not null check (hour between 0 and 23),
  factor real not null,
  months text not null,
  primary key (direction, day_type, hour)
);
alter table prior_shape enable row level security; -- no policies: only security-definer functions read it

-- the previous hand-written pattern, kept as the fallback until LTA data is loaded
create or replace function prior_factor_hand(p_dir text, p_dow int, p_hr int) returns real
language sql immutable set search_path = public, pg_temp as $$
  select (case
    when p_hr between 0 and 3 then 0.7
    when p_dir = 'jb_to_sg' then case
      when p_dow between 1 and 5 and p_hr between 4 and 9 then
        (array[1.4, 2.2, 3.0, 2.6, 1.7, 1.2])[p_hr - 3] + case when p_dow = 1 and p_hr between 5 and 7 then 0.3 else 0 end
      when p_dow = 0 and p_hr between 14 and 23 then (array[1.2, 1.4, 1.8, 2.3, 2.8, 3.0, 2.8, 2.3, 1.7, 1.3])[p_hr - 13]
      when p_dow = 6 and p_hr between 20 and 23 then 1.3
      when p_dow between 1 and 5 and p_hr between 18 and 20 then 1.2
      else 1.0 end
    else case
      when p_dow = 5 and p_hr between 15 and 23 then (array[1.3, 1.8, 2.4, 3.0, 3.0, 2.6, 2.0, 1.5, 1.2])[p_hr - 14]
      when p_dow between 1 and 4 and p_hr between 17 and 21 then (array[1.6, 2.2, 2.2, 1.7, 1.3])[p_hr - 16]
      when p_dow = 6 and p_hr between 6 and 12 then (array[1.2, 1.6, 2.2, 2.4, 2.2, 1.8, 1.4])[p_hr - 5]
      when p_dow = 0 and p_hr between 8 and 11 then 1.4
      else 1.0 end
  end)::real
$$;

-- Rebuild the shape from the last 3 loaded months. Called by tools/pv-bus.mjs after each monthly import.
create or replace function refresh_prior_shape() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from prior_shape where true;
  with months as (select distinct month from stop_volume order by month desc limit 3),
  v as (
    -- JB -> SG travellers tap at Woodlands about an hour after joining the queue in JB, so shift that side back 1 h
    select case lta_code when '46101' then 'sg_to_jb' else 'jb_to_sg' end dir, day_type,
           (hour - case lta_code when '46109' then 1 else 0 end + 24) % 24 hr, avg(tap_in + tap_out) vol
    from stop_volume where lta_code in ('46101', '46109') and month in (select month from months)
    group by 1, 2, 3),
  stats as (select dir, day_type, percentile_cont(0.5) within group (order by vol) med, max(vol) mx from v group by 1, 2),
  -- peak height per direction and day type: the busiest hour's queue multiple, from known checkpoint behaviour
  peak(dir, day_type, p) as (values ('jb_to_sg', 'weekday', 3.0), ('jb_to_sg', 'weekend', 1.8),
                                    ('sg_to_jb', 'weekday', 2.2), ('sg_to_jb', 'weekend', 2.4)),
  grid as (select d.dir, d.day_type, h from (select distinct dir, day_type from v) d cross join generate_series(0, 23) h)
  insert into prior_shape (direction, day_type, hour, factor, months)
  select g.dir, g.day_type, g.h,
         case
           when v.vol is null then 0.7                                    -- no buses this hour (small hours)
           when v.vol <= s.med then greatest(0.6, v.vol / s.med)::real     -- quieter than a typical hour
           else (1 + (pk.p - 1) * (v.vol - s.med) / nullif(s.mx - s.med, 0))::real  -- busier: scale up to the peak
         end,
         (select string_agg(month, ',' order by month) from months)
  from grid g join stats s using (dir, day_type) join peak pk using (dir, day_type)
  left join v on v.dir = g.dir and v.day_type = g.day_type and v.hr = g.h;
  get diagnostics n = row_count;
  return n;
end $$;

-- typical-week factor: LTA-calibrated shape x day-of-week effects; the hand pattern until data exists
create or replace function prior_factor(p_dir text, p_dow int, p_hr int) returns real
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select s.factor * (case
        when p_dir = 'sg_to_jb' and p_dow = 5 and p_hr between 15 and 23 then 1.35   -- Friday evening exodus
        when p_dir = 'sg_to_jb' and p_dow = 6 and p_hr between 6 and 12 then 1.1     -- Saturday morning
        when p_dir = 'sg_to_jb' and p_dow = 0 and p_hr between 6 and 12 then 0.85
        when p_dir = 'jb_to_sg' and p_dow = 0 and p_hr between 14 and 23 then 1.3    -- Sunday evening return
        when p_dir = 'jb_to_sg' and p_dow = 6 and p_hr between 14 and 23 then 0.85
        when p_dir = 'jb_to_sg' and p_dow = 1 and p_hr between 4 and 8 then 1.1      -- Monday morning
        else 1 end)
     from prior_shape s
     where s.direction = p_dir and s.hour = p_hr and s.day_type = case when p_dow in (0, 6) then 'weekend' else 'weekday' end),
    prior_factor_hand(p_dir, p_dow, p_hr))::real
$$;

revoke all on table prior_shape from public, anon, authenticated;
revoke all on function prior_factor_hand(text, int, int) from public, anon, authenticated;
revoke all on function refresh_prior_shape() from public, anon, authenticated;
revoke all on function prior_factor(text, int, int) from public, anon, authenticated;
grant execute on function refresh_prior_shape() to service_role;

select refresh_prior_shape();
