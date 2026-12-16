-- The typical-week shape came out jagged: LTA's hourly tap counts at the checkpoint bus stops swing from hour to hour
-- (weekday SG->JB 20h 2.11, 21h 1.07, 22h 2.20, 23h 1.13), so a single hour read "Jammed" while the hours either side
-- were calm. A checkpoint queue does not halve and double within the hour, so the shape is smoothed over neighbouring
-- hours (1-2-1 weights, wrapping round midnight). Peaks keep their place; single-hour spikes are flattened.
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
  peak(dir, day_type, p) as (values ('jb_to_sg', 'weekday', 3.0), ('jb_to_sg', 'weekend', 1.8),
                                    ('sg_to_jb', 'weekday', 2.2), ('sg_to_jb', 'weekend', 2.4)),
  grid as (select d.dir, d.day_type, h from (select distinct dir, day_type from v) d cross join generate_series(0, 23) h),
  raw as (
    select g.dir, g.day_type, g.h,
           case
             when v.vol is null then 0.7
             when v.vol <= s.med then greatest(0.6, v.vol / s.med)
             else 1 + (pk.p - 1) * (v.vol - s.med) / nullif(s.mx - s.med, 0)
           end f
    from grid g join stats s using (dir, day_type) join peak pk using (dir, day_type)
    left join v on v.dir = g.dir and v.day_type = g.day_type and v.hr = g.h)
  insert into prior_shape (direction, day_type, hour, factor, months)
  select r.dir, r.day_type, r.h,
         ((p.f + 2 * r.f + nx.f) / 4)::real,
         (select string_agg(month, ',' order by month) from months)
  from raw r
  join raw p on p.dir = r.dir and p.day_type = r.day_type and p.h = (r.h + 23) % 24
  join raw nx on nx.dir = r.dir and nx.day_type = r.day_type and nx.h = (r.h + 1) % 24;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function refresh_prior_shape() from public, anon, authenticated;
grant execute on function refresh_prior_shape() to service_role;

select refresh_prior_shape();
