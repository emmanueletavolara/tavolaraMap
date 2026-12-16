-- Da eseguire a mano nel SQL editor di Supabase dopo la migrazione
-- 20261216160000_poi_areas_and_identities.sql.
-- Abilita un account già registrato nell'app a inserire, modificare ed eliminare
-- i punti di interesse, le loro aree e le identità.
--
-- Sostituisci l'email con quella del tuo account registrato su tavolaraMap.

insert into public.poi_editors (user_id, role, notes)
select id, 'admin', 'Amministratore TavolaraMap'
from auth.users
where lower(email) = lower('SOSTITUISCI_CON_LA_TUA_EMAIL')
on conflict (user_id) do update
  set role = excluded.role;
