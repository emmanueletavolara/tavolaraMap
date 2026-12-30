-- Livello AIS per monitoraggio traghetti di linea Porto San Paolo - Tavolara
-- e imbarcazioni nel raggio dell'isola di Tavolara (~15 km / 8 miglia nautiche).

begin;

-- 1. Catalogo traghetti di linea Porto San Paolo - Tavolara.
-- I codici MMSI restano nulli finché non vengono abbinati dal segnale AIS reale o da un editor.
create table if not exists public.ferry_fleet (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  mmsi text unique,
  operator text not null default 'Compagnia Traghetti Tavolara',
  route_name text not null default 'Porto San Paolo - Tavolara',
  vessel_kind text not null default 'line_ferry',
  length_m double precision,
  capacity integer,
  active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ferry_fleet_kind_check check (vessel_kind in ('line_ferry', 'shuttle', 'excursion')),
  constraint ferry_fleet_mmsi_check check (mmsi is null or mmsi ~ '^[0-9]{9}$')
);

comment on table public.ferry_fleet is
  'Flotta dei traghetti di linea Porto San Paolo - Tavolara. Lettura pubblica, gestione riservata agli editor POI.';

drop trigger if exists ferry_fleet_touch_updated_at on public.ferry_fleet;
create trigger ferry_fleet_touch_updated_at
  before update on public.ferry_fleet
  for each row
  execute procedure private.touch_updated_at();

alter table public.ferry_fleet enable row level security;

drop policy if exists ferry_fleet_select_public on public.ferry_fleet;
create policy ferry_fleet_select_public
  on public.ferry_fleet
  for select
  to anon, authenticated
  using (true);

drop policy if exists ferry_fleet_insert_editor on public.ferry_fleet;
create policy ferry_fleet_insert_editor
  on public.ferry_fleet
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists ferry_fleet_update_editor on public.ferry_fleet;
create policy ferry_fleet_update_editor
  on public.ferry_fleet
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists ferry_fleet_delete_editor on public.ferry_fleet;
create policy ferry_fleet_delete_editor
  on public.ferry_fleet
  for delete
  to authenticated
  using (public.is_poi_editor());

revoke all on table public.ferry_fleet from public, anon, authenticated;
grant select on table public.ferry_fleet to anon, authenticated;
grant insert, update, delete on table public.ferry_fleet to authenticated;

-- Semi verificati delle motonavi storiche della linea Porto San Paolo - Tavolara (MMSI da abbinare da segnale AIS).
insert into public.ferry_fleet (name, operator, route_name, vessel_kind, notes) values
  ('L''Invincibile', 'Compagnia Traghetti Tavolara', 'Porto San Paolo - Tavolara', 'line_ferry', 'Motonave di linea storica Porto San Paolo - Spalmatore di Terra.'),
  ('Il Falcone', 'Compagnia Traghetti Tavolara', 'Porto San Paolo - Tavolara', 'line_ferry', 'Motonave di linea Porto San Paolo - Spalmatore di Terra.'),
  ('Il Sir Lawrence', 'Compagnia Traghetti Tavolara', 'Porto San Paolo - Tavolara', 'line_ferry', 'Motonave di linea Porto San Paolo - Spalmatore di Terra.'),
  ('L''Onda II', 'Compagnia Traghetti Tavolara', 'Porto San Paolo - Tavolara', 'line_ferry', 'Motonave di linea Porto San Paolo - Spalmatore di Terra.')
on conflict (name) do nothing;

-- 2. Ultime posizioni AIS live nel raggio di Tavolara (1 riga per imbarcazione MMSI).
create table if not exists public.ais_vessels_latest (
  mmsi text primary key,
  name text not null default '',
  callsign text,
  imo text,
  vessel_class text not null default 'motor',
  ais_ship_type integer,
  is_line_ferry boolean not null default false,
  ferry_fleet_id uuid references public.ferry_fleet (id) on delete set null,
  latitude double precision not null,
  longitude double precision not null,
  sog_kn double precision,
  cog_deg double precision,
  heading_deg double precision,
  nav_status text not null default '',
  length_m double precision,
  beam_m double precision,
  destination text not null default '',
  route_direction text not null default 'cruising',
  distance_tavolara_m integer,
  source text not null default 'ais',
  observed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ais_vessels_mmsi_check check (mmsi ~ '^[0-9]{9}$'),
  constraint ais_vessels_lat_check check (latitude between -90 and 90),
  constraint ais_vessels_lon_check check (longitude between -180 and 180),
  constraint ais_vessels_class_check check (
    vessel_class in ('line_ferry', 'ferry', 'sail', 'motor', 'fishing', 'cargo', 'other')
  ),
  constraint ais_vessels_route_dir_check check (
    route_direction in (
      'to_tavolara',
      'to_porto_san_paolo',
      'docked_psp',
      'docked_tavolara',
      'anchored',
      'cruising'
    )
  )
);

comment on table public.ais_vessels_latest is
  'Ultima posizione AIS ricevuta per ciascuna imbarcazione nel raggio di Tavolara. Lettura pubblica, aggiornamento da Edge Function ais-tracker.';

create index if not exists ais_vessels_latest_observed_idx
  on public.ais_vessels_latest (observed_at desc);
create index if not exists ais_vessels_latest_ferry_idx
  on public.ais_vessels_latest (is_line_ferry, observed_at desc);
create index if not exists ais_vessels_latest_class_idx
  on public.ais_vessels_latest (vessel_class);

drop trigger if exists ais_vessels_latest_touch_updated_at on public.ais_vessels_latest;
create trigger ais_vessels_latest_touch_updated_at
  before update on public.ais_vessels_latest
  for each row
  execute procedure private.touch_updated_at();

alter table public.ais_vessels_latest enable row level security;

drop policy if exists ais_vessels_latest_select_public on public.ais_vessels_latest;
create policy ais_vessels_latest_select_public
  on public.ais_vessels_latest
  for select
  to anon, authenticated
  using (true);

revoke all on table public.ais_vessels_latest from public, anon, authenticated;
grant select on table public.ais_vessels_latest to anon, authenticated;

-- 3. Storico posizioni AIS (tracce, densità barche nell'AMP e analisi corse).
create table if not exists public.ais_positions_history (
  id bigint generated always as identity primary key,
  mmsi text not null,
  ferry_fleet_id uuid references public.ferry_fleet (id) on delete set null,
  is_line_ferry boolean not null default false,
  latitude double precision not null,
  longitude double precision not null,
  sog_kn double precision,
  cog_deg double precision,
  heading_deg double precision,
  route_direction text not null default 'cruising',
  source text not null default 'ais',
  observed_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  constraint ais_history_lat_check check (latitude between -90 and 90),
  constraint ais_history_lon_check check (longitude between -180 and 180)
);

comment on table public.ais_positions_history is
  'Storico posizioni AIS nel raggio di Tavolara per tracce, statistiche di affluenza e puntualità traghetti.';

create index if not exists ais_positions_history_mmsi_obs_idx
  on public.ais_positions_history (mmsi, observed_at desc);
create index if not exists ais_positions_history_ferry_obs_idx
  on public.ais_positions_history (is_line_ferry, observed_at desc);
create index if not exists ais_positions_history_obs_idx
  on public.ais_positions_history (observed_at desc);

alter table public.ais_positions_history enable row level security;

drop policy if exists ais_positions_history_select_public on public.ais_positions_history;
create policy ais_positions_history_select_public
  on public.ais_positions_history
  for select
  to anon, authenticated
  using (true);

revoke all on table public.ais_positions_history from public, anon, authenticated;
grant select on table public.ais_positions_history to anon, authenticated;

-- 4. Registro automatico delle corse rilevate Porto San Paolo <-> Tavolara.
create table if not exists public.ferry_crossings_log (
  id uuid primary key default gen_random_uuid(),
  ferry_fleet_id uuid references public.ferry_fleet (id) on delete set null,
  mmsi text not null,
  vessel_name text not null,
  direction text not null,
  departed_at timestamptz not null,
  arrived_at timestamptz,
  duration_min integer,
  avg_speed_kn double precision,
  status text not null default 'in_transit',
  created_at timestamptz not null default now(),
  constraint ferry_crossings_dir_check check (direction in ('to_tavolara', 'to_porto_san_paolo')),
  constraint ferry_crossings_status_check check (status in ('in_transit', 'completed'))
);

comment on table public.ferry_crossings_log is
  'Corse dei traghetti di linea Porto San Paolo - Tavolara rilevate automaticamente dal passaggio AIS tra i due moli.';

create index if not exists ferry_crossings_log_departed_idx
  on public.ferry_crossings_log (departed_at desc);
create index if not exists ferry_crossings_log_mmsi_status_idx
  on public.ferry_crossings_log (mmsi, status, departed_at desc);

alter table public.ferry_crossings_log enable row level security;

drop policy if exists ferry_crossings_log_select_public on public.ferry_crossings_log;
create policy ferry_crossings_log_select_public
  on public.ferry_crossings_log
  for select
  to anon, authenticated
  using (true);

revoke all on table public.ferry_crossings_log from public, anon, authenticated;
grant select on table public.ferry_crossings_log to anon, authenticated;

-- 5. RPC pubblica (security invoker) per caricare in una sola chiamata stato AIS live, flotta e corse recenti.
create or replace function public.get_ais_snapshot(p_max_age_min integer default 45)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'fetched_at', now(),
    'vessels', coalesce((
      select jsonb_agg(to_jsonb(v) order by v.is_line_ferry desc, v.observed_at desc)
      from public.ais_vessels_latest v
      where v.observed_at >= now() - make_interval(mins => greatest(5, least(coalesce(p_max_age_min, 45), 1440)))
    ), '[]'::jsonb),
    'fleet', coalesce((
      select jsonb_agg(to_jsonb(f) order by f.name asc)
      from public.ferry_fleet f
      where f.active = true
    ), '[]'::jsonb),
    'recent_crossings', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.departed_at desc)
      from (
        select *
        from public.ferry_crossings_log
        where departed_at >= now() - interval '24 hours'
        order by departed_at desc
        limit 20
      ) c
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_ais_snapshot(integer) from public;
grant execute on function public.get_ais_snapshot(integer) to anon, authenticated;

commit;
