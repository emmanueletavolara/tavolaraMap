import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const OWNED_PARCELS = [
  { parcel: "547/2", note: "Casa a corte (Dürnbach 1)" },
  { parcel: "543", note: "Fienile rosso e pascolo a ovest" },
  { parcel: "547/3", note: "Proprietà confermata" },
  { parcel: "547/4", note: "Proprietà confermata" },
  { parcel: "547/1", note: "Proprietà confermata" },
  { parcel: "539", note: "Proprietà confermata" },
  { parcel: "530/3", note: "Proprietà confermata" },
];

const EXCLUDED_PARCELS = [
  { parcel: "562", note: "Vicini — campo a sud" },
  { parcel: "561", note: "Vicini — Dürnbach 2 (edificio grigio a corte)" },
  { parcel: "544", note: "Non di Emmanuele" },
  { parcel: "530/1", note: "Non di Emmanuele" },
  { parcel: "530/2", note: "Non di Emmanuele" },
  { parcel: "528/1", note: "Non di Emmanuele" },
  { parcel: "548/1", note: "Non di Emmanuele" },
];

const MODEL_STATE = {
  pageTitle: "Gemello digitale – Dürnbach 1",
  katastralgemeinde: "KG 14126 Kicking",
  areaM2: 126531,
  areaHectares: 12.65,
  buildingsOwned: [
    { name: "Casa a corte (Dürnbach 1)", osmRef: "relation/10507076" },
    { name: "Fienile rosso (~55 m a ovest)", osmRef: "way/458760571" },
  ],
  buildingsNeighbors: [
    { name: "Edificio grigio a corte (~75 m a sud-est, Dürnbach 2)", parcel: "561" },
  ],
  elementsModeled: {
    woodenFencesMeters: 786,
    woodenFenceSegments: 5,
    whiteElectricFence: "ESCLUSA (provvisoria per lavori movimento terra)",
    horseTrackM2: 1777,
    courtyardM2: 1173,
    barnFacade: "Facciata fotografica reale della stalla",
  },
  sources: [
    "BEV ALS DTM/DSM 1 m (serie 20250915, precedente allo spianamento, CC BY 4.0)",
    "basemap.at ortofoto 30 cm (CC BY 4.0)",
    "OpenStreetMap (ODbL)",
  ],
  androidConstraint:
    "Immagini leggere caricate a parte, caricamento robusto e messaggio visibile a schermo in caso di errore.",
};

export default defineTool({
  description: prompt`
    Verifica i confini catastali confermati di Dürnbach 1 (KG 14126 Kicking), controlla
    se una singola particella appartiene a Emmanuele o ai vicini e consulta lo stato del modello 3D.
  `,
  inputSchema: z.object({
    parcel: z
      .string()
      .optional()
      .describe("Numero particella da controllare (es. '547/2' o '562'). Ometti per l'intero riepilogo."),
  }),
  effect: "read",
  async execute({ parcel }) {
    if (parcel) {
      const normalized = parcel.trim();
      const owned = OWNED_PARCELS.find((p) => p.parcel === normalized);
      if (owned) {
        return { parcel: normalized, status: "owned_by_emmanuele", note: owned.note };
      }
      const excluded = EXCLUDED_PARCELS.find((p) => p.parcel === normalized);
      if (excluded) {
        return { parcel: normalized, status: "not_owned", note: excluded.note };
      }
      return {
        parcel: normalized,
        status: "unknown",
        note: "Particella non presente nell'elenco verificato; chiedi conferma a Emmanuele prima di includerla.",
      };
    }

    return {
      ownedParcels: OWNED_PARCELS,
      excludedParcels: EXCLUDED_PARCELS,
      modelState: MODEL_STATE,
    };
  },
});
