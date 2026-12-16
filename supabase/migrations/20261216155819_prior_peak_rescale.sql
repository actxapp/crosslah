-- Smoothing (20261216145302_smooth_prior_shape) pulled each peak toward its neighbours, so the busiest hour read ~10% low
-- (weekday JB->SG 7 am 2.7 instead of the known 3.0). After smoothing, the part above normal (factor > 1) is
-- stretched back so each direction/day type peaks at its known level again. Hours at or below 1 are unchanged.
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
    left join v on v.dir = g.dir and v.day_type = g.day_type and v.hr = g.h),
  smooth as (
    select r.dir, r.day_type, r.h, (p.f + 2 * r.f + nx.f) / 4 f
    from raw r
    join raw p on p.dir = r.dir and p.day_type = r.day_type and p.h = (r.h + 23) % 24
    join raw nx on nx.dir = r.dir and nx.day_type = r.day_type and nx.h = (r.h + 1) % 24),
  top as (select dir, day_type, max(f) mx from smooth group by 1, 2)
  insert into prior_shape (direction, day_type, hour, factor, months)
  select s.dir, s.day_type, s.h,
         (case when s.f > 1 and t.mx > 1 then 1 + (s.f - 1) * (pk.p - 1) / (t.mx - 1) else s.f end)::real,
         (select string_agg(month, ',' order by month) from months)
  from smooth s join top t using (dir, day_type) join peak pk using (dir, day_type);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function refresh_prior_shape() from public, anon, authenticated;
grant execute on function refresh_prior_shape() to service_role;

select refresh_prior_shape();
