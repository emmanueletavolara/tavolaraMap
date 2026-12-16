-- Da eseguire a mano nel SQL editor, dopo il deploy della funzione occhio-unico.
-- Non è una migrazione: supabase db push non lo applica.
-- Sostituisci i segnaposto. Non committare i valori veri.

-- 1. Segreto condiviso con l'header x-occhio-secret (stringa lunga casuale).
select vault.create_secret(
  'SOSTITUISCI_CON_UN_SEGRETO_LUNGO',
  'occhio_cron_secret',
  'Header x-occhio-secret della funzione occhio-unico'
);

-- 2. Chiave anon o publishable, usata solo da pg_cron per chiamare la funzione.
--    Non è la service_role.
select vault.create_secret(
  'SOSTITUISCI_CON_LA_CHIAVE_PUBBLICA',
  'occhio_anon_key',
  'Chiave anon letta da pg_cron'
);

-- 3. Due giri al giorno esattamente alle 08:00 e alle 20:00 ora di Roma tutto l'anno.
--    Il job si sveglia alle 06, 07, 18, 19 UTC e invoca la funzione solo quando
--    l'ora locale di Europe/Rome è 8 o 20 (gestisce sia ora solare sia ora legale).
select cron.schedule(
  'occhio-unico-12h',
  '0 6,7,18,19 * * *',
  $$
  do $job$
  begin
    if extract(hour from now() at time zone 'Europe/Rome') in (8, 20) then
      perform net.http_post(
        url := 'https://SOSTITUISCI_PROJECT_REF.supabase.co/functions/v1/occhio-unico',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'occhio_anon_key'),
          'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'occhio_anon_key'),
          'x-occhio-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'occhio_cron_secret')
        ),
        body := '{"mode":"run"}'::jsonb
      );
    end if;
  end;
  $job$;
  $$
);

-- 4. Pulizia: osservazioni più vecchie di 30 giorni e risposte di pg_net più vecchie di 2 giorni.
select cron.schedule(
  'occhio-unico-pulizia',
  '17 3 * * *',
  $$
  delete from public.eye_observations where fetched_at < now() - interval '30 days';
  delete from net._http_response where created < now() - interval '2 days';
  $$
);
