-- Schema atteso da tavolaraMap.
-- Applicare nel SQL editor di Supabase oppure, con la CLI, da questa cartella:
--   supabase db push
--
-- Preferenze di viaggio, colonna user_profiles.travel_preferences (jsonb):
--   {"pets": false, "family": false, "accessibility": false}
-- Il client legge e scrive solo questo oggetto.
-- Non esistono le colonne travels_with_pets, travels_with_family,
-- disability_needs e other_preferences: registrazione e profilo usavano
-- nomi diversi e qui sono stati unificati.
--
-- Il nome in raw_user_meta_data è solo un'etichetta da copiare nel profilo
-- al momento dell'iscrizione. Non va usato nelle policy RLS: l'utente può
-- modificarlo da solo.

begin;

create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to postgres, service_role;

create table public.pois (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  category text not null,
  type text not null default 'location',
  latitude double precision not null,
  longitude double precision not null,
  images_urls text[] not null default '{}',
  accessibility_info text not null default '',
  opening_hours text,
  price_info text,
  booking_required boolean not null default false,
  contact_info text,
  created_at timestamptz not null default now(),
  constraint pois_category_check check (
    category in ('beach', 'mountain', 'restaurant', 'port', 'landmark')
  ),
  constraint pois_type_check check (
    type in ('location', 'service', 'store', 'dock', 'activity')
  ),
  constraint pois_latitude_check check (latitude between -90 and 90),
  constraint pois_longitude_check check (longitude between -180 and 180)
);

comment on table public.pois is
  'Punti di interesse mostrati in mappa e in Esplora. Lettura pubblica, nessuna scrittura dal client.';

create index pois_category_idx on public.pois (category);
create index pois_name_idx on public.pois (name);

create table public.user_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  avatar_url text,
  travel_preferences jsonb not null default '{"pets":false,"family":false,"accessibility":false}'::jsonb,
  created_at timestamptz not null default now(),
  constraint user_profiles_travel_preferences_object check (
    jsonb_typeof(travel_preferences) = 'object'
  ),
  constraint user_profiles_travel_preferences_shape check (
    travel_preferences ? 'pets'
    and travel_preferences ? 'family'
    and travel_preferences ? 'accessibility'
    and jsonb_typeof(travel_preferences -> 'pets') = 'boolean'
    and jsonb_typeof(travel_preferences -> 'family') = 'boolean'
    and jsonb_typeof(travel_preferences -> 'accessibility') = 'boolean'
  )
);

comment on column public.user_profiles.travel_preferences is
  'Oggetto jsonb {pets, family, accessibility}, tutti booleani.';

create table public.user_interactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  poi_id uuid not null references public.pois (id) on delete cascade,
  type text not null,
  timestamp timestamptz not null default now(),
  constraint user_interactions_type_check check (type in ('visit', 'view', 'favorite'))
);

comment on table public.user_interactions is
  'Interazioni dell''utente con un POI. Il profilo legge type = visit, ordinate per timestamp.';

create index user_interactions_user_type_timestamp_idx
  on public.user_interactions (user_id, type, timestamp desc);

create index user_interactions_poi_id_idx
  on public.user_interactions (poi_id);

alter table public.pois enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_interactions enable row level security;

create policy pois_select_public
  on public.pois
  for select
  to anon, authenticated
  using (true);

create policy user_profiles_select_own
  on public.user_profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

create policy user_profiles_update_own
  on public.user_profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy user_interactions_select_own
  on public.user_interactions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy user_interactions_insert_own
  on public.user_interactions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_interactions_update_own
  on public.user_interactions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy user_interactions_delete_own
  on public.user_interactions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.pois from anon, authenticated;
revoke all on table public.user_profiles from anon, authenticated;
revoke all on table public.user_interactions from anon, authenticated;

grant select on table public.pois to anon, authenticated;
grant select, update on table public.user_profiles to authenticated;
grant select, insert, update, delete on table public.user_interactions to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (id, email, name, travel_preferences)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    '{"pets":false,"family":false,"accessibility":false}'::jsonb
  );
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute procedure private.handle_new_user();

insert into public.pois (
  id,
  name,
  description,
  category,
  type,
  latitude,
  longitude,
  images_urls,
  accessibility_info,
  booking_required
) values
  (
    '6f1c0a01-0000-4000-8000-000000000001',
    'Spiaggia dello Spalmatore di Terra',
    'Spiaggia e approdo sul lato sud-ovest di Tavolara. Qui arrivano i traghetti da Porto San Paolo.',
    'beach',
    'location',
    40.89398,
    9.68316,
    '{}',
    'Tratto sabbioso e pianeggiante vicino all''approdo.',
    false
  ),
  (
    '6f1c0a01-0000-4000-8000-000000000002',
    'Porto San Paolo',
    'Porto sul continente, a Loiri Porto San Paolo, da cui partono i traghetti per Tavolara.',
    'port',
    'dock',
    40.88104,
    9.63752,
    '{}',
    'Molo di imbarco per i traghetti verso l''isola.',
    false
  ),
  (
    '6f1c0a01-0000-4000-8000-000000000003',
    'Punta Timone',
    'Capo nord-orientale di Tavolara, dove sorge il faro dell''isola.',
    'landmark',
    'location',
    40.92613,
    9.73530,
    '{}',
    'Zona impervia: non è un approdo turistico.',
    false
  ),
  (
    '6f1c0a01-0000-4000-8000-000000000004',
    'Monte Cannone',
    'Vetta dell''isola, segnata sulle carte come Punta Cannone (558 m). Il sentiero attrezzato sale dallo Spalmatore di Terra.',
    'mountain',
    'location',
    40.89829,
    9.69811,
    '{}',
    'Sentiero esposto, non adatto a chi ha difficoltà motorie.',
    false
  ),
  (
    '6f1c0a01-0000-4000-8000-000000000005',
    'Cala di Levante',
    'Insenatura a nord-est, indicata sulle carte come Cala del Faro. È in zona di servitù militare e non è accessibile ai visitatori.',
    'beach',
    'location',
    40.91948,
    9.73086,
    '{}',
    'Accesso vietato: area militare.',
    false
  ),
  (
    '6f1c0a01-0000-4000-8000-000000000006',
    'Ristorante da Tonino',
    'Ristorante sullo Spalmatore di Terra, accanto alla spiaggia e all''approdo.',
    'restaurant',
    'location',
    40.89424,
    9.68364,
    '{}',
    'Sul piano dell''approdo, vicino alla spiaggia.',
    false
  )
on conflict (id) do nothing;

commit;
