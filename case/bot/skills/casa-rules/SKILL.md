---
description: Usa questa skill prima di modificare schema dati, logica PIN, filtri "Da verificare", duplicati o rilasci manuali su Vercel per l'app CASA.
---

# Regole e checklist operativa CASA

1. **Dati generali e strutturati**: non progettare campi legati a una sola vista; mantieni la struttura pulita per filtri e ricerche diverse.
2. **Mai nascondere annunci incompleti**: passa gli annunci attraverso `listing_triage` (`action="audit"`) così restano visibili come **"Da verificare"** con la lista esatta di ciò che manca da chiedere al proprietario/agenzia.
3. **Classifica predefinita senza login**: **"Migliori offerte"**, ordinata soprattutto per prezzo al metro quadro (€/m²).
4. **Analisi selettiva**: esegui o proponi "Edificio e zona" e "Panoramica della zona" **solo** per immobili presenti tra i seguiti/selezionati dall'utente.
5. **PIN e protezione brute-force**: tutte le scritture (seguire, modificare, caricare foto, eliminare) richiedono verifica PIN lato database; blocco per singolo dispositivo + limite globale più alto; tieni presente il bug aperto sul messaggio di blocco dal secondo PIN sbagliato.
6. **Deploy manuale e rollback**: prova sempre su un'anteprima prima di pubblicare su `casa-property-intelligence.vercel.app`, verifica assenza di perdita dati e conserva la versione precedente pronta per il rollback. Non esporre credenziali (es. chiave Google Street View solo tramite env var/secret).
7. Chiudi indicando se conviene il **Lenovo ThinkPad X1** (database, PR #2, script raccolta dati, deploy) oppure il **telefono Android** (consultazione rapida "Migliori offerte").
