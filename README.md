# tavolaraMap

Mappa, meteo e vista 3D dell’isola di Tavolara, in Gallura. Un solo progetto Expo per web, Android e iOS. Il repository è la fonte del codice, dello schema Supabase e della funzione meteo.

Senza variabili d’ambiente l’app parte lo stesso: la mappa mostra sei punti di esempio e il meteo resta spento, con un messaggio. Con Supabase configurato legge l’Occhio Unico dal vivo.

## Requisiti

- Node.js 20 o successivo
- npm
- Per il telefono: Expo Go, sulla stessa rete del computer

## Installazione e avvio

```bash
npm install
cp .env.example .env
npx expo start --web
```

`.env.example` contiene l’URL del progetto e la chiave publishable. Sono valori pubblici: l’app li legge solo dall’ambiente, non li tiene scritti nel codice. Non mettere mai la chiave `service_role` in `.env`.

Sul telefono: `npx expo start` e il QR di Expo Go. La mappa nativa usa `react-native-maps` (Apple Maps su iOS, Google Maps dentro Expo Go). La vista 3D è sul web; sul telefono la scheda 3D rimanda al meteo.

Una build Android autonoma, fuori da Expo Go, richiede una chiave Google Maps. Il web non la usa.

## Mappa

Sul web, MapLibre e lo stile [OpenFreeMap Liberty](https://tiles.openfreemap.org/styles/liberty), senza chiave. Il pulsante Catasto, solo sul web, disegna le particelle di Tavolara lette da Supabase. L’attribuzione di OpenFreeMap e OpenStreetMap resta in mappa.

## Gestione punti di interesse, aree e identità

Dal pulsante **Gestisci POI** (in Mappa o nel Profilo) l’amministratore può inserire, modificare ed eliminare i punti di interesse direttamente nell’app:

- **Punto e area**: posiziona il punto sulla mappa (o da coordinate GPS) e disegna il perimetro poligonale dell’area specifica; sul web i vertici sono trascinabili ed è possibile sovrapporre il Catasto come riferimento. La superficie in m² e la geometria PostGIS vengono calcolate automaticamente sul server.
- **Identità multiple**: ogni punto può essere collegato a una o più identità specifiche (es. Luogo, Servizio, Attività, Approdo/Ormeggio, Ristorazione, Negozio/Noleggio) tramite relazione molti-a-molti, ed è possibile creare nuove identità dal catalogo nell’editor.
- **Permessi**: la lettura dei punti è pubblica; inserimento, modifica ed eliminazione sono riservati agli account presenti in `public.poi_editors`. Per abilitare il proprio account si esegue `supabase/manual/enable_poi_editor.sql` nel SQL editor di Supabase.

## Webcam Live

Sulla schermata iniziale c’è il pulsante Webcam Live. L’immagine di Cala Tramontana arriva direttamente da `https://stazioni.meteoproject.it/webcam/tavolara/tavolara.jpg`, nel telefono e nel browser, con un parametro che cambia ogni minuto. Non passa dal nostro server e non viene salvata. Sotto, il credito AMP Tavolara / MeteoProject e il link alla pagina ufficiale.

## Meteo, Occhio Unico

La scheda Meteo chiama le funzioni pubbliche `get_occhio_state` e `get_occhio_history` con la chiave publishable. Mostra la sintesi in italiano, il vento in nodi, il mare, la visibilità, le allerte e un grafico dello storico.

I fotogrammi delle webcam non vengono salvati né mostrati. SkylineWebcams si apre solo sulla pagina ufficiale. Le altre sorgenti restano dei rispettivi gestori (AMP Tavolara / MeteoProject, WhatsUpCams, Vedetta, Panoramicams / Windy). Il vento e la pressione di riferimento arrivano dal METAR LIEO di NOAA.

La raccolta gira nella Edge Function `supabase/functions/occhio-unico` (file `index.ts`, `lib.ts`, `templates.ts`). Il prototipo Python in `occhio/` è solo un riferimento e non entra nel deploy.

## Vista 3D e Astronomia

Sul web la scheda 3D usa il motore in `viewer/scene.ts` (WebGL1, senza librerie). Il terreno è la griglia a 8 bit in `public/terrain/`, ricavata dalle heightmap in `assets/terrain/` (PNG a 16 bit, decimetri sul mare, riga 0 a nord). `assets/terrain/terrain.glb` è lo stesso terreno in glTF, con origine 40,905 N 9,705 E. I colori del cielo, del mare e del vento seguono lo stato meteo dal vivo, integrati dal motore astronomico `utils/astronomy.ts` (volta stellata, Via Lattea, Luna con fase reale, pianeti principali, sciami di stelle cadenti, eclissi e selettore rapido Adesso / Tramonto / Notte). La scheda Meteo mostra inoltre il pannello Astronomia sopra Tavolara anche su telefono.

## Catasto

`supabase/migrations/20261216140000_cadastral.sql` crea solo le tabelle `cadastral_parcels` e `cadastral_sheets`, con PostGIS e lettura pubblica. I poligoni non sono nel file: sono già caricati nel progetto.

Provengono dalla cartografia catastale INSPIRE dell’Agenzia delle Entrate, licenza CC-BY 4.0, scaricata per comune e convertita da RDN2008 geografiche (EPSG:6706) a WGS84 (EPSG:4326). Non ci sono dati sugli intestatari.

## Schema Supabase

Le migrazioni, in ordine, stanno in `supabase/migrations/`:

1. `20251216120000_initial_schema.sql` — punti di interesse, profili, interazioni, con RLS.
2. `20261216120000_occhio_unico.sql` — sorgenti, osservazioni e storico meteo. Solo numeri e URL, nessuna immagine.
3. `20261216130000_occhio_unico_server.sql` — indici, `pg_cron` / `pg_net`, e le funzioni `get_occhio_state` e `get_occhio_history`.
4. `20261216140000_cadastral.sql` — schema del catasto, senza dati.
5. `20261216150000_eye_sources.sql` — anagrafica delle sorgenti. Le URL servono alla funzione, non all’app.
6. `20261216160000_poi_areas_and_identities.sql` — aree poligonali dei POI (GeoJSON + PostGIS), catalogo identità con relazione molti-a-molti (`identities`, `poi_identities`) e tabella permessi `poi_editors`.

Profilo: `user_profiles.travel_preferences` è `{"pets","family","accessibility"}`, tutti booleani. La riga nasce da un trigger all’iscrizione. Il nome non entra nelle policy.

Queste migrazioni sono già applicate al progetto `kycyuqxetzsxmryusokd`. Il primo `supabase db push` da zero, su un database dove lo schema c’è già ma la cronologia delle migrazioni no, va preparato così, una versione alla volta:

```bash
supabase migration repair --status applied 20251216120000
supabase migration repair --status applied 20261216120000
supabase migration repair --status applied 20261216130000
supabase migration repair --status applied 20261216140000
supabase migration repair --status applied 20261216150000
```

## Segreti, Vault e cron

Il segreto della funzione e i job non stanno nel repository. Dopo il deploy della funzione, nel SQL editor si esegue `supabase/manual/occhio_cron.sql` sostituendo i segnaposto:

1. `occhio_cron_secret` in Vault: una stringa lunga, la stessa che pg_cron manda nell’header `x-occhio-secret`.
2. `occhio_anon_key` in Vault: la chiave publishable, non la `service_role`.
3. Il job `occhio-unico-12h` controlla l’ora di `Europe/Rome` e chiama la funzione alle 08:00 e alle 20:00 locali tutto l’anno (sia con ora solare sia con ora legale) con `{"mode":"run"}`.
4. Il job `occhio-unico-pulizia` alle 03:17 UTC cancella le osservazioni più vecchie di 30 giorni.

La funzione esige il JWT del progetto (`verify_jwt` in `supabase/config.toml`) e, in più, il confronto del segreto con Vault.

## GitHub Actions

Sulle pull request, `.github/workflows/ci.yml` esegue `npm ci`, `npx tsc --noEmit` e `npx expo export --platform web`.

Sul push a `main`, `.github/workflows/supabase.yml` applica le migrazioni e pubblica la funzione. Se manca anche uno solo tra `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` e `SUPABASE_PROJECT_REF`, il job termina senza errore e scrive che il deploy è stato saltato.

Per aggiungerli: nel repository GitHub, Settings, Secrets and variables, Actions, New repository secret. Il riferimento del progetto è `kycyuqxetzsxmryusokd`. Il token e la password del database si creano dalla dashboard di Supabase e non vanno nel codice.

## Vercel

`vercel.json` lancia `npx expo export --platform web` e pubblica la cartella `dist`. Le richieste che non sono file statici tornano a `index.html`.

Nel progetto Vercel vanno impostate, per Production e Preview:

- `EXPO_PUBLIC_SUPABASE_URL` = `https://kycyuqxetzsxmryusokd.supabase.co`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` = la chiave publishable indicata in `.env.example`

Senza queste due variabili il sito si costruisce lo stesso, ma meteo, catasto e accesso restano spenti.

## Controlli

```bash
npx tsc --noEmit
npx expo-doctor
npx expo export --platform web
npx expo export --platform android
```
