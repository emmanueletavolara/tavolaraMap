-- Regia manuale dei 9 scenari adattivi (3 macro-posizioni x 3 livelli di ricorrenza)
-- e mappa privata dei ricordi personali ("Sono già stato tanti anni fa con foto/ricordi").

begin;

-- 1. Regia manuale degli scenari (editabile dagli editor in V2, lettura pubblica per l'app).
create table if not exists public.scenario_flows (
  id uuid primary key default gen_random_uuid(),
  macro_zone text not null,
  recurrence text not null,
  headline text not null,
  subtitle text not null default '',
  priority_blocks text[] not null default '{}',
  contextual_question text not null default '',
  sort_order integer not null default 100,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint scenario_flows_macro_zone_check check (
    macro_zone in ('far', 'sardinia', 'island')
  ),
  constraint scenario_flows_recurrence_check check (
    recurrence in ('first_time', 'returning', 'past_memories')
  ),
  constraint scenario_flows_unique_pair unique (macro_zone, recurrence)
);

comment on table public.scenario_flows is
  'Sequenze e testi configurabili a mano per i 9 scenari (macro-posizione x ricorrenza utente). Lettura pubblica, modifica riservata agli editor POI.';

drop trigger if exists scenario_flows_touch_updated_at on public.scenario_flows;
create trigger scenario_flows_touch_updated_at
  before update on public.scenario_flows
  for each row
  execute procedure private.touch_updated_at();

alter table public.scenario_flows enable row level security;

drop policy if exists scenario_flows_select_public on public.scenario_flows;
create policy scenario_flows_select_public
  on public.scenario_flows
  for select
  to anon, authenticated
  using (true);

drop policy if exists scenario_flows_insert_editor on public.scenario_flows;
create policy scenario_flows_insert_editor
  on public.scenario_flows
  for insert
  to authenticated
  with check (public.is_poi_editor());

drop policy if exists scenario_flows_update_editor on public.scenario_flows;
create policy scenario_flows_update_editor
  on public.scenario_flows
  for update
  to authenticated
  using (public.is_poi_editor())
  with check (public.is_poi_editor());

drop policy if exists scenario_flows_delete_editor on public.scenario_flows;
create policy scenario_flows_delete_editor
  on public.scenario_flows
  for delete
  to authenticated
  using (public.is_poi_editor());

revoke all on table public.scenario_flows from public, anon, authenticated;
grant select on table public.scenario_flows to anon, authenticated;
grant insert, update, delete on table public.scenario_flows to authenticated;

-- Semi iniziali per i 9 scenari (3 x 3), modificabili progressivamente in V2.
insert into public.scenario_flows (
  macro_zone,
  recurrence,
  headline,
  subtitle,
  priority_blocks,
  contextual_question,
  sort_order
) values
  (
    'far',
    'first_time',
    'Scopri Tavolara da lontano',
    'Esplora l’isola in 3D con il cielo reale, leggi storie e curiosità e scopri il periodo migliore per venire.',
    array['3d_live', 'storia_curiosita', 'stagionalita', 'webcam_live', 'come_arrivare'],
    'In quale periodo dell’anno ti piacerebbe visitare Tavolara?',
    10
  ),
  (
    'far',
    'returning',
    'Bentornato a Tavolara, anche da lontano',
    'Guarda com’è il mare adesso dalla webcam e scopri gli angoli dell’isola che ancora ti mancano.',
    array['webcam_live', 'meteo_occhio', 'luoghi_mancanti', '3d_live', 'finestra_fuori_stagione'],
    'Quale lato dell’isola vorresti esplorare nel prossimo ritorno?',
    20
  ),
  (
    'far',
    'past_memories',
    'Ritrova sulla mappa la Tavolara dei tuoi ricordi',
    'Usa le tue foto e ciò che ricordi di tanti anni fa per segnare i luoghi visti e confrontarli con l’isola di oggi.',
    array['mappa_ricordi', '3d_live', 'confronto_ieri_oggi', 'storia_curiosita', 'webcam_live'],
    'In che anno o periodo sei stato a Tavolara l’ultima volta?',
    30
  ),
  (
    'sardinia',
    'first_time',
    'Sei vicino a Tavolara: prepariamo la traversata',
    'Controlla vento, mare e webcam di Cala Tramontana per decidere se partire oggi o domani da Porto San Paolo.',
    array['meteo_mare_oggi', 'webcam_live', 'traghetti_porto', 'cale_riparate', 'consigli_prima_volta'],
    'Con chi vieni sull’isola (da solo, coppia, famiglia o amici)?',
    40
  ),
  (
    'sardinia',
    'returning',
    'Si parte oggi per Tavolara?',
    'Semaforo rapido su vento, mare e traghetti da Porto San Paolo per scegliere subito la cala giusta.',
    array['semaforo_vento', 'webcam_live', 'traghetti_porto', 'cale_riparate', 'servizi_prenotabili'],
    'Preferisci mare calmo in spiaggia o un percorso panoramico?',
    50
  ),
  (
    'sardinia',
    'past_memories',
    'Sei a un passo dai luoghi dei tuoi ricordi',
    'Apri la tua mappa dei ricordi per vedere quali posti di tanti anni fa puoi rivedere oggi con questo meteo.',
    array['mappa_ricordi', 'semaforo_vento', 'traghetti_porto', 'webcam_live', 'confronto_ieri_oggi'],
    'C’è una foto o una cala precisa che vuoi ritrovare in questa gita?',
    60
  ),
  (
    'island',
    'first_time',
    'Benvenuto su Tavolara',
    'Orientati subito sulla mappa, scopri le cale riparate dal vento di oggi, i servizi vicini e le regole dell’AMP.',
    array['mappa_gps', 'cale_riparate', 'regole_amp', 'servizi_vicini', 'orario_rientro'],
    'Quanto tempo ti fermi oggi sull’isola?',
    70
  ),
  (
    'island',
    'returning',
    'Sei di nuovo sull’isola',
    'Punta dritto ai sentieri meno battuti, alle cale riparate dal vento attuale e ai luoghi che ancora non hai segnato.',
    array['mappa_gps', 'semaforo_vento', 'percorsi_collegati', 'luoghi_mancanti', 'orario_rientro'],
    'Vuoi segnare una nuova tappa nella tua mappa personale?',
    80
  ),
  (
    'island',
    'past_memories',
    'Cammina dentro i tuoi ricordi di Tavolara',
    'Confronta dal vivo i luoghi delle tue vecchie foto con la mappa GPS e aggiungi nuove memorie al tuo percorso.',
    array['mappa_ricordi', 'mappa_gps', 'confronto_ieri_oggi', 'semaforo_vento', 'orario_rientro'],
    'Hai riconosciuto il punto esatto di una tua vecchia foto?',
    90
  )
on conflict (macro_zone, recurrence) do nothing;

-- 2. Mappa personale dei ricordi passati (privata per ciascun utente autenticato).
create table if not exists public.user_past_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  poi_id uuid references public.pois (id) on delete set null,
  title text not null,
  place_label text not null default '',
  visited_year integer,
  period_label text not null default '',
  memory_text text not null default '',
  photo_notes text not null default '',
  photo_urls text[] not null default '{}',
  latitude double precision not null,
  longitude double precision not null,
  certainty text not null default 'approx',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_past_memories_year_check check (
    visited_year is null or (visited_year between 1900 and 2100)
  ),
  constraint user_past_memories_lat_check check (latitude between -90 and 90),
  constraint user_past_memories_lon_check check (longitude between -180 and 180),
  constraint user_past_memories_certainty_check check (
    certainty in ('exact', 'approx', 'uncertain')
  )
);

comment on table public.user_past_memories is
  'Mappa personale dei luoghi visti anni fa a Tavolara, con anno, racconto e riferimenti fotografici. Privata per ogni utente.';

create index if not exists user_past_memories_user_year_idx
  on public.user_past_memories (user_id, visited_year asc nulls last, created_at desc);

create index if not exists user_past_memories_poi_id_idx
  on public.user_past_memories (poi_id);

drop trigger if exists user_past_memories_touch_updated_at on public.user_past_memories;
create trigger user_past_memories_touch_updated_at
  before update on public.user_past_memories
  for each row
  execute procedure private.touch_updated_at();

alter table public.user_past_memories enable row level security;

drop policy if exists user_past_memories_select_own on public.user_past_memories;
create policy user_past_memories_select_own
  on public.user_past_memories
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists user_past_memories_insert_own on public.user_past_memories;
create policy user_past_memories_insert_own
  on public.user_past_memories
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists user_past_memories_update_own on public.user_past_memories;
create policy user_past_memories_update_own
  on public.user_past_memories
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists user_past_memories_delete_own on public.user_past_memories;
create policy user_past_memories_delete_own
  on public.user_past_memories
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_past_memories from public, anon, authenticated;
grant select, insert, update, delete on table public.user_past_memories to authenticated;

commit;
