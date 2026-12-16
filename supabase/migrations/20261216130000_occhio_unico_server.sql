-- Occhio Unico su server: estensioni cron/net, indici, verifica segreto (Vault), endpoint pubblici di lettura.
-- Il segreto in Vault e i job pg_cron non sono qui: si creano a mano, vedi supabase/manual/occhio_cron.sql.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create index if not exists eye_observations_source_sha_idx on public.eye_observations (source_id, image_sha1);
create index if not exists eye_observations_source_fetched_idx on public.eye_observations (source_id, fetched_at desc);
create index if not exists eye_observations_fetched_idx on public.eye_observations (fetched_at);

-- confronta il segreto della Edge Function con quello in Vault; eseguibile solo da service_role
create or replace function public.occhio_check_secret(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_secret, '') <> '' and exists (
    select 1 from vault.decrypted_secrets
    where name = 'occhio_cron_secret' and decrypted_secret = p_secret);
$$;
revoke all on function public.occhio_check_secret(text) from public, anon, authenticated;
grant execute on function public.occhio_check_secret(text) to service_role;

-- endpoint pubblico: stato unico + allerte + fonti (RLS di sola lettura)
create or replace function public.get_occhio_state()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'computed_at', s.computed_at,
    'state', to_jsonb(s) - 'id' - 'created_at' - 'detail' - 'alerts',
    'alerts', coalesce(s.alerts, '[]'::jsonb),
    'sources', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', src.id, 'name', src.name, 'kind', src.kind, 'lat', src.latitude, 'lon', src.longitude,
        'view_bearing_deg', src.view_bearing_deg, 'view_fov_deg', src.view_fov_deg, 'sees_tavolara', src.sees_tavolara,
        'page_url', src.page_url, 'status', o.status, 'observed_at', o.observed_at) order by src.user_number nulls last, src.id), '[]'::jsonb)
      from public.eye_sources src
      left join lateral (
        select e.status, e.observed_at from public.eye_observations e
        where e.source_id = src.id order by e.fetched_at desc limit 1) o on true
      where src.active),
    'attribution', 'Dati: METAR LIEO (NOAA AviationWeather), AMP Tavolara/MeteoProject, webcam pubbliche (solo valori derivati)')
  from public.eye_state_history s
  order by s.computed_at desc
  limit 1;
$$;

create or replace function public.get_occhio_history(p_hours integer default 24)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'computed_at', h.computed_at, 'sky_class', h.sky_class, 'cloud_cover', h.cloud_cover, 'visibility_index', h.visibility_index,
    'sea_state', h.sea_state, 'wind_speed_kn', h.wind_speed_kn, 'wind_gust_kn', h.wind_gust_kn, 'wind_dir_deg', h.wind_dir_deg,
    'temperature_c', h.temperature_c, 'humidity_pct', h.humidity_pct, 'pressure_hpa', h.pressure_hpa, 'rain', h.rain,
    'alerts', h.alerts) order by h.computed_at), '[]'::jsonb)
  from public.eye_state_history h
  where h.computed_at >= now() - make_interval(hours => least(greatest(coalesce(p_hours, 24), 1), 168));
$$;

revoke all on function public.get_occhio_state() from public;
revoke all on function public.get_occhio_history(integer) from public;
grant execute on function public.get_occhio_state() to anon, authenticated, service_role;
grant execute on function public.get_occhio_history(integer) to anon, authenticated, service_role;
