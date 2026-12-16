-- Aree poligonali dei POI, identità specifiche multiple (relazione molti-a-molti)
-- e gestione permessi editor per l'inserimento dei punti dall'app.

begin;

create extension if not exists postgis with schema extensions;

-- 1. Account abilitati alla gestione dei POI (nessuna scrittura dal client).
create table if not exists public.poi_editors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'editor',
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint poi_editors_role_check check (role in ('admin', 'editor'))
);

comment on table public.poi_editors is
  'Utenti autorizzati a inserire, modificare ed eliminare punti di interesse, aree e identità dall''app.';

alter table public.poi_editors enable row level security;

drop policy if exists poi_editors_select_own on public.poi_editors;
create policy poi_editors_select_own
  on public.poi_editors
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.poi_editors from anon, authenticated;
grant select on table public.poi_editors to authenticated;

create or replace function public.is_poi_editor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.poi_editors
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_poi_editor() from public, anon, authenticated;
grant execute on function public.is_poi_editor() to authenticated;

-- 2. Colonne area e metadati su public.pois.
alter table public.pois
  add column if not exists area_geojson jsonb,
  add column if not exists area_geom extensions.geometry(MultiPolygon, 4326),
  add column if not exists area_m2 double precision,
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

alter table public.pois drop constraint if exists pois_area_geojson_polygon_check;
alter table public.pois
  add constraint pois_area_geojson_polygon_check check (
    area_geojson is null
    or (
      jsonb_typeof(area_geojson) = 'object'
      and area_geojson ->> 'type' in ('Polygon', 'MultiPolygon')
      and jsonb_typeof(area_geojson -> 'coordinates') = 'array'
    )
  );

create index if not exists pois_area_geom_idx
  on public.pois using gist (area_geom);

comment on column public.pois.area_geojson is
  'Area del punto di interesse in formato GeoJSON Polygon/MultiPolygon (WGS84).';
comment on column public.pois.area_geom is
  'Geometria PostGIS sincronizzata automaticamente da area_geojson (EPSG:4326).';
comment on column public.pois.area_m2 is
  'Superficie stimata dell''area in metri quadri (EPSG:32632).';

create or replace function private.sync_poi_area()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parsed extensions.geometry;
  extracted extensions.geometry;
begin
  new.updated_at := now();

  if tg_op = 'INSERT' and new.created_by is null then
    new.created_by := (select auth.uid());
  end if;

  if new.area_geojson is null then
    new.area_geom := null;
    new.area_m2 := null;
  else
    parsed := extensions.ST_SetSRID(
      extensions.ST_GeomFromGeoJSON(new.area_geojson::text),
      4326
    );
    extracted := extensions.ST_CollectionExtract(extensions.ST_MakeValid(parsed), 3);
    if extracted is null or extensions.ST_IsEmpty(extracted) then
      raise exception 'L''area disegnata non forma un poligono valido.';
    end if;
    new.area_geom := extensions.ST_Multi(extracted);
    new.area_m2 := round(
      extensions.ST_Area(extensions.ST_Transform(new.area_geom, 32632))::numeric,
      1
    )::double precision;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_poi_area() from public, anon, authenticated;

drop trigger if exists pois_sync_area_trigger on public.pois;
create trigger pois_sync_area_trigger
  before insert or update on public.pois
  for each row
  execute procedure private.sync_poi_area();

-- 3. Catalogo delle identità specifiche e relazione molti-a-molti con i POI.
create table if not exists public.identities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  kind text not null default 'custom',
  color text not null default '#0066cc',
  description text not null default '',
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  constraint identities_slug_check check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint identities_kind_check check (kind in ('luogo', 'servizio', 'attivita', 'custom'))
);

comment on table public.identities is
  'Identità specifiche collegabili ai punti di interesse (es. Luogo, Servizio, Attività e sottotipi).';

create table if not exists public.poi_identities (
  poi_id uuid not null references public.pois (id) on delete cascade,
  identity_id uuid not null references public.identities (id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now(),
  primary key (poi_id, identity_id)
);

comment on table public.poi_identities is
  'Relazione molti-a-molti tra punti di interesse e una o più identità specifiche.';

create index if not exists poi_identities_identity_id_idx
  on public.poi_identities (identity_id);

-- Identità di base pronte all'uso.
insert into public.identities (slug, name, kind, color, description, sort_order) values
  ('luogo', 'Luogo', 'luogo', '#2e7d32', 'Luogo fisico, spiaggia, cala, sentiero o punto geografico.', 10),
  ('servizio', 'Servizio', 'servizio', '#0066cc', 'Servizio utile al visitatore (es. traghetti, bagni, info, assistenza).', 20),
  ('attivita', 'Attività', 'attivita', '#d35400', 'Esperienza, escursione, diving, noleggio o attività guidata.', 30),
  ('approdo', 'Approdo / Ormeggio', 'servizio', '#00838f', 'Pontile, banchina, molo o campo boe.', 40),
  ('ristorazione', 'Ristorazione', 'servizio', '#c0392b', 'Ristorante, bar o punto di ristoro.', 50),
  ('negozio', 'Negozio / Noleggio', 'servizio', '#7b1fa2', 'Punto vendita, attrezzature o noleggio.', 60)
on conflict (slug) do nothing;

-- Collega eventuali POI già presenti alla loro identità corrispondente al campo type.
insert into public.poi_identities (poi_id, identity_id)
select p.id, i.id
from public.pois p
join public.identities i
  on i.slug = case p.type
    when 'location' then 'luogo'
    when 'service' then 'servizio'
    when 'activity' then 'attivita'
    when 'dock' then 'approdo'
    when 'store' then 'negozio'
    else 'luogo'
  end
on conflict (poi_id, identity_id) do nothing;

-- 4. Policy RLS e permessi su pois, identities e poi_identities.
alter table public.identities enable row level security;
alter table public.poi_identities enable row level security;

drop policy if exists identities_select_public on public.identities;
create policy identities_select_public
  on public.identities
  for select
  to anon, authenticated
  using (true);

drop policy if exists identities_insert_editor on public.identities;
create policy identities_insert_editor
  on public.identities
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists identities_update_editor on public.identities;
create policy identities_update_editor
  on public.identities
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists identities_delete_editor on public.identities;
create policy identities_delete_editor
  on public.identities
  for delete
  to authenticated
  using (public.is_poi_editor());

drop policy if exists poi_identities_select_public on public.poi_identities;
create policy poi_identities_select_public
  on public.poi_identities
  for select
  to anon, authenticated
  using (true);

drop policy if exists poi_identities_insert_editor on public.poi_identities;
create policy poi_identities_insert_editor
  on public.poi_identities
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists poi_identities_update_editor on public.poi_identities;
create policy poi_identities_update_editor
  on public.poi_identities
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists poi_identities_delete_editor on public.poi_identities;
create policy poi_identities_delete_editor
  on public.poi_identities
  for delete
  to authenticated
  using (public.is_poi_editor());

drop policy if exists pois_insert_editor on public.pois;
create policy pois_insert_editor
  on public.pois
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists pois_update_editor on public.pois;
create policy pois_update_editor
  on public.pois
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists pois_delete_editor on public.pois;
create policy pois_delete_editor
  on public.pois
  for delete
  to authenticated
  using (public.is_poi_editor());

revoke all on table public.identities from anon, authenticated;
revoke all on table public.poi_identities from anon, authenticated;

grant select on table public.identities to anon, authenticated;
grant insert, update, delete on table public.identities to authenticated;

grant select on table public.poi_identities to anon, authenticated;
grant insert, update, delete on table public.poi_identities to authenticated;

grant insert, update, delete on table public.pois to authenticated;

comment on table public.pois is
  'Punti di interesse con area opzionale e identità multiple. Lettura pubblica, scrittura riservata agli account in public.poi_editors.';

commit;
