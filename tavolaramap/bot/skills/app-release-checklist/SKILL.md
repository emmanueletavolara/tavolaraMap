---
description: Usa questa skill prima di preparare una PR, un rilascio su Vercel o modifiche a Supabase, catasto, Occhio Unico o webcam in TavolaraMap.
---

# Checklist rilascio e conformità TavolaraMap

1. Chiama `project_status` per ricontrollare i vincoli attivi e i crediti richiesti.
2. Verifica che tutti i testi visibili all'utente nell'app, nel README e nella descrizione della PR siano in **italiano**.
3. Controlla che nessun segreto (service role key, token Vault, password DB) sia presente nel codice o nei file tracciati. La chiave publishable/anon di Supabase va sempre letta da `EXPO_PUBLIC_SUPABASE_ANON_KEY`, mai come fallback hardcoded nel codice di produzione.
4. Controlla la conformità webcam:
   - nessuna immagine webcam salvata su disco, database o storage;
   - SkylineWebcams solo in modalità incorporata (embed);
   - il pulsante "Webcam Live" in home punta alla webcam AMP di Cala Tramontana.
5. Verifica che i crediti siano esposti nell'app: Copernicus DEM, OpenStreetMap ODbL, Agenzia delle Entrate CC-BY 4.0, NOAA METAR e i proprietari delle webcam.
6. Prima di proporre il completamento di una modifica, ricorda che merge su `main` e deploy richiedono l'approvazione esplicita di Emmanuele.
7. Chiudi indicando se per questa operazione conviene il **Lenovo ThinkPad X1** (es. git, build Expo, verifica DB/PR) oppure il **telefono Android** (es. test rapido su `tavolaramap.vercel.app`).
