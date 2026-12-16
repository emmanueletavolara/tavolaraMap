-- Solo schema. Le geometrie sono già nel progetto Supabase e non stanno in questo file.
-- Import: cartografia catastale INSPIRE dell'Agenzia delle Entrate (download per comune,
-- licenza CC-BY 4.0), da RDN2008 geografiche (EPSG:6706) a WGS84 (EPSG:4326).
-- Nessun dato sugli intestatari.
-- Catasto terreni (cartografia catastale) per l'isola di Tavolara e isolotti vicini.
-- Fonte: Agenzia delle Entrate, Cartografia catastale INSPIRE, download massivo per comune, licenza CC-BY 4.0.

create extension if not exists postgis with schema extensions;

create table public.cadastral_parcels (
  id uuid primary key default gen_random_uuid(),
  comune_code text not null,
  comune_name text not null,
  sezione text not null default '',
  foglio integer not null,
  allegato text not null default '',
  sviluppo text not null default '',
  particella text not null,
  national_reference text not null unique,
  inspire_id text not null unique,
  label text not null,
  parcel_kind text not null default 'particella',
  sheet_reference text not null,
  sheet_label text,
  island text not null,
  is_tavolara boolean not null default true,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  area_m2 double precision,
  source text not null,
  source_url text,
  source_date date,
  license text not null default 'CC-BY 4.0',
  attribution text not null default 'Cartografia catastale - Agenzia delle Entrate (CC-BY 4.0)',
  imported_at timestamptz not null default now(),
  constraint cadastral_parcels_kind_check check (parcel_kind in ('particella','acqua','strada')),
  constraint cadastral_parcels_foglio_check check (foglio > 0)
);
comment on table public.cadastral_parcels is 'Particelle del catasto terreni (Agenzia delle Entrate, CC-BY 4.0) per Tavolara e isolotti vicini. island indica l''isola; is_tavolara = true solo per l''isola di Tavolara. Nessun dato sugli intestatari. Lettura pubblica, nessuna scrittura dal client.';
comment on column public.cadastral_parcels.geom is 'Geometria MultiPolygon in WGS84 (EPSG:4326), convertita da RDN2008 geografiche (EPSG:6706).';
comment on column public.cadastral_parcels.area_m2 is 'Area calcolata in EPSG:32632 (UTM 32N).';
create index cadastral_parcels_geom_idx on public.cadastral_parcels using gist (geom);
create index cadastral_parcels_comune_foglio_particella_idx on public.cadastral_parcels (comune_code, foglio, particella);
create index cadastral_parcels_island_idx on public.cadastral_parcels (island);

create table public.cadastral_sheets (
  id uuid primary key default gen_random_uuid(),
  comune_code text not null,
  comune_name text not null,
  sezione text not null default '',
  foglio integer not null,
  allegato text not null default '',
  sviluppo text not null default '',
  sheet_reference text not null unique,
  sheet_label text not null,
  inspire_id text not null unique,
  island text not null,
  is_tavolara boolean not null default true,
  parcel_count integer,
  map_scale integer,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  area_m2 double precision,
  source text not null,
  source_url text,
  source_date date,
  source_version_date date,
  license text not null default 'CC-BY 4.0',
  attribution text not null default 'Cartografia catastale - Agenzia delle Entrate (CC-BY 4.0)',
  imported_at timestamptz not null default now()
);
comment on table public.cadastral_sheets is 'Bordi delle mappe catastali (fogli e allegati/sviluppi) dell''Agenzia delle Entrate, CC-BY 4.0, per Tavolara e isolotti vicini. Lettura pubblica, nessuna scrittura dal client.';
create index cadastral_sheets_geom_idx on public.cadastral_sheets using gist (geom);

alter table public.cadastral_parcels enable row level security;
alter table public.cadastral_sheets enable row level security;

create policy cadastral_parcels_select_public on public.cadastral_parcels for select to anon, authenticated using (true);
create policy cadastral_sheets_select_public on public.cadastral_sheets for select to anon, authenticated using (true);

revoke all on table public.cadastral_parcels from anon, authenticated;
revoke all on table public.cadastral_sheets from anon, authenticated;
grant select on table public.cadastral_parcels to anon, authenticated;
grant select on table public.cadastral_sheets to anon, authenticated;
