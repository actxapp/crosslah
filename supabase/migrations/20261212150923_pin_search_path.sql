-- Pin search_path on the SQL helpers (Supabase advisor lint 0011_function_search_path_mutable).
alter function public.sg_now() set search_path = public, pg_temp;
alter function public.k_for(smallint) set search_path = public, pg_temp;
alter function public.level_of(real) set search_path = public, pg_temp;
alter function public.is_peak(timestamp) set search_path = public, pg_temp;
