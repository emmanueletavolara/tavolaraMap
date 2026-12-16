-- Occhio Unico: modello meteo unificato da webcam + stazioni (nessuna immagine salvata, solo numeri derivati e URL)
create table public.eye_sources (
  id text primary key,
  user_number smallint,
  name text not null,
  kind text not null check (kind in ('webcam','station')),
  provider text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  view_bearing_deg real check (view_bearing_deg >= 0 and view_bearing_deg < 360),
  view_fov_deg real check (view_fov_deg > 0 and view_fov_deg <= 360),
  view_is_estimate boolean not null default true,
  sees_tavolara boolean,
  distance_to_tavolara_km real,
  image_url text,
  page_url text,
  licence_notes text,
  transient_only boolean not null default false,
  colour_reliable boolean not null default true,
  regions jsonb,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.eye_observations (
  id bigint generated always as identity primary key,
  source_id text not null references public.eye_sources(id) on delete cascade,
  run_id uuid not null,
  observed_at timestamptz,
  fetched_at timestamptz not null,
  time_source text check (time_source in ('last-modified','fetch','ocr-overlay','metar')),
  status text not null check (status in ('ok','stale','night','error')),
  age_min real,
  daylight real check (daylight between 0 and 1),
  sun_elevation_deg real,
  brightness real check (brightness between 0 and 1),
  cloud_cover real check (cloud_cover between 0 and 1),
  cloud_cover_conf real check (cloud_cover_conf between 0 and 1),
  sky_class text check (sky_class in ('clear','partly','overcast','rain','fog')),
  sky_class_conf real check (sky_class_conf between 0 and 1),
  visibility_index real check (visibility_index between 0 and 1),
  visibility_conf real check (visibility_conf between 0 and 1),
  tavolara_visible boolean,
  haze_index real check (haze_index between 0 and 1),
  sea_state text check (sea_state in ('calm','rippled','choppy','rough')),
  sea_state_conf real check (sea_state_conf between 0 and 1),
  whitecap_ratio real,
  sea_texture real,
  wind_speed_kn real check (wind_speed_kn >= 0),
  wind_gust_kn real check (wind_gust_kn >= 0),
  wind_dir_deg real check (wind_dir_deg >= 0 and wind_dir_deg <= 360),
  wind_conf real check (wind_conf between 0 and 1),
  temperature_c real,
  humidity_pct real check (humidity_pct between 0 and 100),
  temp_conf real check (temp_conf between 0 and 1),
  pressure_hpa real,
  rain boolean,
  rain_mm real,
  rain_conf real check (rain_conf between 0 and 1),
  image_sha1 text,
  metrics jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index eye_observations_source_time_idx on public.eye_observations (source_id, observed_at desc);
create index eye_observations_run_idx on public.eye_observations (run_id);

create table public.eye_state_history (
  id bigint generated always as identity primary key,
  run_id uuid not null unique,
  computed_at timestamptz not null,
  sky_class text check (sky_class in ('clear','partly','overcast','rain','fog')),
  sky_class_conf real,
  cloud_cover real,
  cloud_cover_conf real,
  visibility_index real,
  visibility_class text check (visibility_class in ('buona','discreta','ridotta','scarsa')),
  visibility_conf real,
  tavolara_visible boolean,
  haze_index real,
  sea_state text check (sea_state in ('calm','rippled','choppy','rough')),
  sea_state_conf real,
  wind_speed_kn real,
  wind_gust_kn real,
  wind_dir_deg real,
  wind_conf real,
  temperature_c real,
  temperature_conf real,
  humidity_pct real,
  pressure_hpa real,
  rain boolean,
  rain_conf real,
  thunder boolean not null default false,
  daylight real,
  alerts jsonb not null default '[]'::jsonb,
  summary_it text,
  sources_used smallint,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index eye_state_history_computed_idx on public.eye_state_history (computed_at desc);

-- ultimo stato fuso
create view public.eye_state with (security_invoker = true) as
  select * from public.eye_state_history order by computed_at desc limit 1;

-- RLS + permessi minimi: lettura pubblica, scrittura solo service_role (che bypassa RLS)
alter table public.eye_sources enable row level security;
alter table public.eye_observations enable row level security;
alter table public.eye_state_history enable row level security;

revoke all on public.eye_sources, public.eye_observations, public.eye_state_history, public.eye_state from anon, authenticated, public;
grant select on public.eye_sources, public.eye_observations, public.eye_state_history, public.eye_state to anon, authenticated;
grant select, insert, update, delete on public.eye_sources, public.eye_observations, public.eye_state_history to service_role;
grant select on public.eye_state to service_role;

create policy "eye_sources lettura pubblica" on public.eye_sources for select to anon, authenticated using (true);
create policy "eye_observations lettura pubblica" on public.eye_observations for select to anon, authenticated using (true);
create policy "eye_state_history lettura pubblica" on public.eye_state_history for select to anon, authenticated using (true);
