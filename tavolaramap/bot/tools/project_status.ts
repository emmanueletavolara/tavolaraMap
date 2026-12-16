import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const PROJECT_SNAPSHOT = {
  appName: "TavolaraMap",
  repository: "https://github.com/emmanueletavolara/tavolaraMap",
  webUrl: "https://tavolaramap.vercel.app",
  stack: "Expo / React Native (web + mobile da unico codebase)",
  supabase: {
    projectName: "tavolaramap-app",
    region: "eu-central-1",
    tier: "free",
    seedPolicy: "Nessun dato di esempio: punti GPS, aree e servizi li fornisce Emmanuele.",
  },
  cadastralLayer: {
    parcelsTotal: 358,
    tavolaraOnlyParcels: 133,
    sheetsTotal: 19,
    source: "Agenzia delle Entrate (INSPIRE)",
    license: "CC-BY 4.0",
    publicReadOnly: true,
  },
  occhioUnico: {
    description: "Modello vettoriale meteo da webcam e stazioni (cielo, pioggia, nebbia, visibilità, vento, mare, temperatura).",
    scheduleRomeTime: ["08:00", "20:00"],
    runtime: "Supabase Edge Function + pg_cron",
    viewer: "Modello 3D di Tavolara (preferito al 2D)",
    areaRules: "Esclusa Olbia città; inclusi Golfo Aranci e Capo Ceraso. Dalla lista di 13 webcam tolte #4, #6, #12, #13.",
    homeButton: "Pulsante Webcam Live -> webcam AMP Tavolara (Cala Tramontana).",
  },
  hardConstraints: [
    "Tutti i testi visibili nell'app devono essere in italiano.",
    "Mai salvare né ripubblicare immagini delle webcam; SkylineWebcams solo embed.",
    "Mai inserire segreti nel codice; le chiavi di cron/Vault vanno configurate fuori dal repo.",
    "Nessun merge o deploy automatico senza approvazione esplicita di Emmanuele.",
    "Telegram è rimandato a dopo GitHub e Vercel.",
  ],
  requiredCredits: [
    "Copernicus DEM",
    "OpenStreetMap (ODbL)",
    "Agenzia delle Entrate (CC-BY 4.0)",
    "NOAA METAR",
    "Proprietari delle webcam",
  ],
  openWork: [
    "Unire la PR #1 dopo approvazione di Emmanuele.",
    "Passare all'integrazione Telegram dopo GitHub e Vercel.",
  ],
};

export default defineTool({
  description: prompt`
    Restituisce lo stato di riferimento e i vincoli del progetto TavolaraMap
    (repository, Supabase, catasto, Occhio Unico, crediti obbligatori e lavori aperti).
  `,
  inputSchema: z.object({
    section: z
      .enum(["all", "supabase", "catasto", "occhio_unico", "vincoli", "crediti", "lavori_aperti"])
      .optional()
      .default("all"),
  }),
  effect: "read",
  async execute({ section }) {
    switch (section) {
      case "supabase":
        return { supabase: PROJECT_SNAPSHOT.supabase };
      case "catasto":
        return { cadastralLayer: PROJECT_SNAPSHOT.cadastralLayer };
      case "occhio_unico":
        return { occhioUnico: PROJECT_SNAPSHOT.occhioUnico };
      case "vincoli":
        return { hardConstraints: PROJECT_SNAPSHOT.hardConstraints };
      case "crediti":
        return { requiredCredits: PROJECT_SNAPSHOT.requiredCredits };
      case "lavori_aperti":
        return { openWork: PROJECT_SNAPSHOT.openWork };
      default:
        return PROJECT_SNAPSHOT;
    }
  },
});
