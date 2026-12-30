-- Schede POI ricche (9 dimensioni), stato editoriale (bozza/revisione/pubblicato),
-- rete di relazioni/percorsi tra POI e archivio privato delle trascrizioni vocali.

begin;

create extension if not exists postgis with schema extensions;

-- 1. Estensione di public.pois con stato editoriale e dimensioni narrative/ambientali.
-- I POI già esistenti restano 'published' per piena retrocompatibilità con V1.
alter table public.pois
  add column if not exists status text not null default 'published',
  add column if not exists elevation_m double precision,
  add column if not exists history text not null default '',
  add column if not exists curiosities text not null default '',
  add column if not exists tips text not null default '',
  add column if not exists terrain_types text[] not null default '{}',
  add column if not exists terrain_notes text not null default '',
  add column if not exists seasonality jsonb not null default '{}'::jsonb,
  add column if not exists weather_profile jsonb not null default '{}'::jsonb;

alter table public.pois drop constraint if exists pois_status_check;
alter table public.pois
  add constraint pois_status_check check (status in ('draft', 'review', 'published'));

alter table public.pois drop constraint if exists pois_elevation_m_check;
alter table public.pois
  add constraint pois_elevation_m_check check (
    elevation_m is null or (elevation_m between -500 and 2000)
  );

alter table public.pois drop constraint if exists pois_seasonality_object_check;
alter table public.pois
  add constraint pois_seasonality_object_check check (jsonb_typeof(seasonality) = 'object');

alter table public.pois drop constraint if exists pois_weather_profile_object_check;
alter table public.pois
  add constraint pois_weather_profile_object_check check (jsonb_typeof(weather_profile) = 'object');

create index if not exists pois_status_idx on public.pois (status);

comment on column public.pois.status is
  'Stato editoriale del POI: draft (bozza), review (in revisione), published (visibile pubblicamente su V1).';
comment on column public.pois.elevation_m is
  'Quota altimetrica o profondità in metri rispetto al livello del mare (negativa per siti subacquei).';
comment on column public.pois.history is
  'Storia del luogo, contesto storico e culturale.';
comment on column public.pois.curiosities is
  'Curiosità, aneddoti, leggende e dettagli poco noti.';
comment on column public.pois.tips is
  'Consigli pratici, attrezzatura, orari consigliati e sicurezza.';
comment on column public.pois.terrain_types is
  'Elenco di tag strutturati del terreno/fondale (es. sabbia, calcare, granito, sentiero_esposto, posidonia).';
comment on column public.pois.terrain_notes is
  'Descrizione libera del tipo di terreno o fondale.';
comment on column public.pois.seasonality is
  'Oggetto JSON con best_months (int[]), avoid_months (int[]), crowd_level (text) e notes (text).';
comment on column public.pois.weather_profile is
  'Oggetto JSON con sheltered_from (text[] direzioni cardinali), exposed_to (text[]), ideal_conditions (text) e warnings (text).';

-- Aggiorna policy di lettura su public.pois: anon vede solo published; gli editor vedono anche draft e review.
drop policy if exists pois_select_public on public.pois;
create policy pois_select_public
  on public.pois
  for select
  to anon
  using (status = 'published');

drop policy if exists pois_select_authenticated on public.pois;
create policy pois_select_authenticated
  on public.pois
  for select
  to authenticated
  using (status = 'published' or public.is_poi_editor());

-- 2. Funzione trigger generica per aggiornare updated_at (in schema private).
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_updated_at() from public, anon, authenticated;

-- 3. Tabella relazioni e percorsi reali tra POI.
create table if not exists public.poi_relations (
  id uuid primary key default gen_random_uuid(),
  from_poi_id uuid not null references public.pois (id) on delete cascade,
  to_poi_id uuid not null references public.pois (id) on delete cascade,
  relation_type text not null,
  bidirectional boolean not null default true,
  distance_m integer,
  duration_min integer,
  elevation_gain_m integer,
  difficulty text,
  track_geojson jsonb,
  notes text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint poi_relations_distinct_pois check (from_poi_id <> to_poi_id),
  constraint poi_relations_type_check check (
    relation_type in (
      'percorso_piedi',
      'percorso_mare',
      'vicino_a',
      'parte_di',
      'servizio_per',
      'alternativa_meteo'
    )
  ),
  constraint poi_relations_distance_check check (distance_m is null or distance_m >= 0),
  constraint poi_relations_duration_check check (duration_min is null or duration_min >= 0),
  constraint poi_relations_elevation_check check (elevation_gain_m is null or elevation_gain_m >= 0),
  constraint poi_relations_difficulty_check check (
    difficulty is null or difficulty in ('facile', 'media', 'impegnativa', 'esperto')
  ),
  constraint poi_relations_track_geojson_check check (
    track_geojson is null
    or (
      jsonb_typeof(track_geojson) = 'object'
      and track_geojson ->> 'type' in ('LineString', 'MultiLineString')
      and jsonb_typeof(track_geojson -> 'coordinates') = 'array'
    )
  ),
  constraint poi_relations_unique_edge unique (from_poi_id, to_poi_id, relation_type)
);

comment on table public.poi_relations is
  'Relazioni e percorsi reali (a piedi, via mare, vicinanza, servizi collegati, alternative meteo) tra due POI.';

create index if not exists poi_relations_from_poi_id_idx on public.poi_relations (from_poi_id);
create index if not exists poi_relations_to_poi_id_idx on public.poi_relations (to_poi_id);
create index if not exists poi_relations_type_idx on public.poi_relations (relation_type);

drop trigger if exists poi_relations_touch_updated_at on public.poi_relations;
create trigger poi_relations_touch_updated_at
  before update on public.poi_relations
  for each row
  execute procedure private.touch_updated_at();

alter table public.poi_relations enable row level security;

drop policy if exists poi_relations_select_anon on public.poi_relations;
create policy poi_relations_select_anon
  on public.poi_relations
  for select
  to anon
  using (
    exists (
      select 1 from public.pois p1
      where p1.id = from_poi_id and p1.status = 'published'
    )
    and exists (
      select 1 from public.pois p2
      where p2.id = to_poi_id and p2.status = 'published'
    )
  );

drop policy if exists poi_relations_select_authenticated on public.poi_relations;
create policy poi_relations_select_authenticated
  on public.poi_relations
  for select
  to authenticated
  using (
    public.is_poi_editor()
    or (
      exists (
        select 1 from public.pois p1
        where p1.id = from_poi_id and p1.status = 'published'
      )
      and exists (
        select 1 from public.pois p2
        where p2.id = to_poi_id and p2.status = 'published'
      )
    )
  );

drop policy if exists poi_relations_insert_editor on public.poi_relations;
create policy poi_relations_insert_editor
  on public.poi_relations
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists poi_relations_update_editor on public.poi_relations;
create policy poi_relations_update_editor
  on public.poi_relations
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists poi_relations_delete_editor on public.poi_relations;
create policy poi_relations_delete_editor
  on public.poi_relations
  for delete
  to authenticated
  using (public.is_poi_editor());

revoke all on table public.poi_relations from anon, authenticated;
grant select on table public.poi_relations to anon, authenticated;
grant insert, update, delete on table public.poi_relations to authenticated;

-- 4. Archivio privato delle trascrizioni vocali e note di analisi (solo editor).
create table if not exists public.poi_voice_notes (
  id uuid primary key default gen_random_uuid(),
  poi_id uuid references public.pois (id) on delete cascade,
  title text not null default '',
  transcript text not null,
  analysis_summary text not null default '',
  extracted_fields jsonb not null default '{}'::jsonb,
  source_channel text not null default 'chat',
  recorded_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint poi_voice_notes_extracted_object_check check (
    jsonb_typeof(extracted_fields) = 'object'
  ),
  constraint poi_voice_notes_source_channel_check check (
    source_channel in ('chat', 'v2_editor', 'upload')
  )
);

comment on table public.poi_voice_notes is
  'Trascrizioni delle registrazioni vocali di Emmanuele e note di analisi condivise. Accesso riservato agli editor POI.';

create index if not exists poi_voice_notes_poi_id_created_idx
  on public.poi_voice_notes (poi_id, created_at desc);

alter table public.poi_voice_notes enable row level security;

drop policy if exists poi_voice_notes_select_editor on public.poi_voice_notes;
create policy poi_voice_notes_select_editor
  on public.poi_voice_notes
  for select
  to authenticated
  using (public.is_poi_editor());

drop policy if exists poi_voice_notes_insert_editor on public.poi_voice_notes;
create policy poi_voice_notes_insert_editor
  on public.poi_voice_notes
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists poi_voice_notes_update_editor on public.poi_voice_notes;
create policy poi_voice_notes_update_editor
  on public.poi_voice_notes
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists poi_voice_notes_delete_editor on public.poi_voice_notes;
create policy poi_voice_notes_delete_editor
  on public.poi_voice_notes
  for delete
  to authenticated
  using (public.is_poi_editor());

revoke all on table public.poi_voice_notes from public, anon, authenticated;
grant select, insert, update, delete on table public.poi_voice_notes to authenticated;

-- 5. Funzione PostGIS (security invoker, rispetta RLS) per distanze geodetiche da un POI.
create or replace function public.get_poi_distances(p_poi_id uuid, p_limit integer default 12)
returns table (
  poi_id uuid,
  name text,
  category text,
  distance_m integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with origin as (
    select
      p.id,
      extensions.ST_SetSRID(extensions.ST_MakePoint(p.longitude, p.latitude), 4326)::extensions.geography as geog
    from public.pois p
    where p.id = p_poi_id
  )
  select
    other.id as poi_id,
    other.name,
    other.category,
    round(
      extensions.ST_Distance(
        origin.geog,
        extensions.ST_SetSRID(extensions.ST_MakePoint(other.longitude, other.latitude), 4326)::extensions.geography
      )
    )::integer as distance_m
  from origin
  join public.pois other on other.id <> origin.id
  order by distance_m asc
  limit greatest(1, least(coalesce(p_limit, 12), 50));
$$;

revoke all on function public.get_poi_distances(uuid, integer) from public;
grant execute on function public.get_poi_distances(uuid, integer) to anon, authenticated;

commit;
