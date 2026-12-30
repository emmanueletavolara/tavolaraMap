-- Da eseguire a mano nel SQL editor di Supabase dopo il deploy della funzione ais-tracker.
-- Non è una migrazione: supabase db push non lo applica.
-- Sostituisci i segnaposto. Non committare mai valori veri.

-- 1. Segreto condiviso con l'header x-ais-secret (deve coincidere col segreto AIS_INGEST_SECRET della Edge Function).
select vault.create_secret(
  'SOSTITUISCI_CON_UN_SEGRETO_AIS',
  'ais_ingest_secret',
  'Header x-ais-secret della funzione ais-tracker'
);

-- 2. Campionamento AIS ogni 5 minuti nelle ore diurne/navigabili (06:00 - 22:00 ora di Roma).
--    Richiede AIS_API_KEY (es. Open Waters) oppure AISHUB_USERNAME configurati come secret sulla Edge Function.
select cron.schedule(
  'ais-tracker-5m',
  '*/5 * * * *',
  $$
  do $job$
  begin
    if extract(hour from now() at time zone 'Europe/Rome') between 6 and 22 then
      perform net.http_post(
        url := 'https://SOSTITUISCI_PROJECT_REF.supabase.co/functions/v1/ais-tracker',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'occhio_anon_key'),
          'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'occhio_anon_key'),
          'x-ais-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ais_ingest_secret')
        ),
        body := '{"mode":"poll"}'::jsonb
      );
    end if;
  end;
  $job$;
  $$
);

-- 3. Pulizia mensile dello storico AIS oltre 90 giorni (mantiene sempre leggero il piano gratuito Supabase).
select cron.schedule(
  'ais-history-pulizia',
  '25 3 * * *',
  $$
  delete from public.ais_positions_history where observed_at < now() - interval '90 days';
  $$
);
