# tavolaraMap

Mappa interattiva dell’isola di Tavolara, in Gallura. È un’app Expo unica per web, Android e iOS: schede Mappa, Esplora e Profilo.

Senza un progetto Supabase l’app parte lo stesso. Mostra un piccolo elenco di punti reali (spiaggia dello Spalmatore di Terra, porto di Porto San Paolo, Punta Timone, Monte Cannone, Cala di Levante, Ristorante da Tonino) e tiene spenta la registrazione, con un messaggio che spiega come attivarla.

## Requisiti

- Node.js 20 o successivo
- npm
- Per il telefono: l’app Expo Go, sullo stesso Wi-Fi del computer

## Installazione

```bash
npm install
```

## Avvio sul web

```bash
npx expo start --web
```

Si apre il browser. La mappa usa [MapLibre GL](https://maplibre.org/) e lo stile gratuito [OpenFreeMap Liberty](https://tiles.openfreemap.org/styles/liberty): non serve una chiave. L’attribuzione di OpenFreeMap, OpenMapTiles e OpenStreetMap resta visibile sulla mappa.

## Avvio sul telefono

```bash
npx expo start
```

Inquadra il QR code con Expo Go (Android) o con la fotocamera (iOS). Sul telefono la mappa è quella di sistema tramite `react-native-maps`: Apple Maps su iOS, Google Maps dentro Expo Go su Android. Non va inserita una chiave per provare l’app con Expo Go.

Una build Android autonoma, fuori da Expo Go, richiede una chiave Google Maps nel progetto nativo. Il web non la usa.

## Supabase

1. Copia `.env.example` in `.env`.
2. Imposta `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_ANON_KEY` con i valori pubblici del progetto. Non usare la chiave `service_role`.
3. Nel SQL editor di Supabase esegui `supabase/migrations/20251216120000_initial_schema.sql`.

Lo script crea `pois`, `user_profiles` e `user_interactions`, con RLS:

- `pois` è leggibile da tutti e non è modificabile dal client.
- `user_profiles` è leggibile e aggiornabile solo dal proprietario. La riga nasce da un trigger all’iscrizione, che copia il nome inserito nel modulo. Il nome non entra nelle policy.
- `user_interactions` è visibile e modificabile solo dal proprietario. Il profilo legge le righe con `type = 'visit'`.

Le preferenze di viaggio stanno in `user_profiles.travel_preferences`, un oggetto JSON:

```json
{"pets": false, "family": false, "accessibility": false}
```

`.env` è nel `.gitignore`. Non committarlo.

Se l’URL o la chiave mancano, o sono ancora i segnaposto del file di esempio, l’app non crea il client Supabase: niente errore all’avvio, dati di esempio in mappa e in Esplora, scheda Profilo con il messaggio di configurazione.

La sessione, quando Supabase è configurato, viene salvata con AsyncStorage sul telefono e nel browser.

## Controlli

```bash
npx tsc --noEmit
npx expo-doctor
npx expo export --platform web
npx expo export --platform android
```
