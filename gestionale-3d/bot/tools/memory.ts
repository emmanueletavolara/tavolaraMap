import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const KV_KEY = "memories:v1";

type MemoryItem = {
  id: string;
  text: string;
  source: "openbot-import" | "session";
  addedAt: string;
};

const SEED_MEMORIES: MemoryItem[] = [
  "Emmanuele Caputo vive in una piccola fattoria a Dürnbach 1, 3122 Dunkelsteinerwald (Bassa Austria), con tre cavalle: Santa, Angelina e Allegra.",
  "Emmanuele usa un telefono Android e un laptop Lenovo ThinkPad X1.",
  "Obiettivo (16 dicembre 2026): costruire un modello 3D realistico, un gemello digitale, della casa e del terreno di Emmanuele da mappe e documenti audio e video; per ora solo l'esterno.",
  "Nel lungo periodo Emmanuele vuole che l'agente \"viva\" dentro il modello 3D, con compiti di monitoraggio e avvisi sulla proprietà.",
  "Il modello 3D è la Page \"Gemello digitale – Dürnbach 1 (bozza 1)\", costruita con il rilievo laser BEV a 1 m e le ortofoto basemap.at su un'area di 1,2 × 1,2 km.",
  "Gli edifici di Emmanuele sono la casa a corte (OSM relation 10507076) e il fienile rosso circa 55 m a ovest (OSM way 458760571); l'edificio grigio a corte circa 75 m a sud-est (Dürnbach 2) è dei vicini.",
  "Il terreno di Emmanuele (KG 14126 Kicking) comprende le particelle 547/2 (casa), 543 (fienile e pascolo a ovest), 547/3, 547/4, 547/1, 539 e 530/3: circa 126.531 m², 12,65 ettari.",
  "Le particelle 562 (campo a sud) e 561 (Dürnbach 2) sono dei vicini; 544, 530/1, 530/2, 528/1 e 548/1 non sono di Emmanuele.",
  "Sul telefono Android di Emmanuele il riquadro 3D era rimasto vuoto o bloccato sul caricamento della foto aerea; è stato risolto con immagini più leggere caricate a parte.",
  "Il 16 dicembre 2026 Emmanuele ha mandato foto del terreno spianato con affossamenti e avvallamenti e ha chiesto suggerimenti: il fondo è argilla bagnata e il consiglio è uno strato portante di pietrisco compattato che drena.",
  "Emmanuele ha chiesto di ricavare dalle foto aeree e dalle sue foto solo le recinzioni e il percorso dei cavalli da applicare al modello 3D, usando la facciata reale della stalla.",
  "Le recinzioni elettriche bianche sono provvisorie, messe per i lavori di movimento terra: non vanno modellate; restano solo le staccionate in legno.",
  "Stato del modello al 16 dicembre 2026: solo staccionate in legno (786 m in 5 tratti), pista dei cavalli di circa 1.777 m², piazzale di circa 1.173 m² e facciata fotografica sulla stalla.",
  "Il rilievo laser del 2025 nel modello è precedente allo spianamento e non mostra le buche attuali; è stato proposto un volo col drone o un giro di foto per una mappa delle pendenze.",
  "Lavoro aperto: verificare sul telefono Android di Emmanuele che l'ultima versione del modello 3D si carichi bene.",
].map((text, index) => ({
  id: `seed-${String(index + 1).padStart(2, "0")}`,
  text,
  source: "openbot-import" as const,
  addedAt: "2026-12-16T14:36:32Z",
}));

function parseMemories(raw: unknown): MemoryItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: MemoryItem[] = [];
  for (const entry of raw) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as Record<string, unknown>).id === "string" &&
      typeof (entry as Record<string, unknown>).text === "string"
    ) {
      const rec = entry as Record<string, unknown>;
      items.push({
        id: String(rec.id),
        text: String(rec.text),
        source: rec.source === "openbot-import" ? "openbot-import" : "session",
        addedAt: typeof rec.addedAt === "string" ? rec.addedAt : new Date().toISOString(),
      });
    }
  }
  return items;
}

const InputSchema = z.object({
  action: z.enum(["list", "search", "add", "remove"]),
  query: z.string().optional(),
  text: z.string().optional(),
  id: z.string().optional(),
});

export default defineTool({
  description: prompt`
    Leggi, cerca, aggiungi o rimuovi memorie persistenti dell'agente Gestionale 3D su host.kv.
    Include le 15 memorie importate da OpenBot.
  `,
  inputSchema: InputSchema,
  effect: (input) => (input.action === "list" || input.action === "search" ? "read" : "write"),
  dryRunResult: (input) => ({ ok: true, dryRun: true, action: input.action }),
  async execute(input, ctx) {
    const existing = parseMemories(await ctx.host.kv.get(KV_KEY));
    const memories = existing ?? [...SEED_MEMORIES];

    if (input.action === "list") {
      return { count: memories.length, memories };
    }
    if (input.action === "search") {
      const q = (input.query ?? "").trim().toLowerCase();
      const matches = q
        ? memories.filter((m) => m.text.toLowerCase().includes(q))
        : memories;
      return { query: q, count: matches.length, memories: matches };
    }
    if (input.action === "add") {
      const text = (input.text ?? "").trim();
      if (!text) return { ok: false, error: "Il campo text è obbligatorio per action='add'." };
      const item: MemoryItem = {
        id: `mem-${Date.now()}`,
        text,
        source: "session",
        addedAt: new Date().toISOString(),
      };
      if (ctx.session.purpose !== "eval") {
        await ctx.host.kv.put(KV_KEY, [...memories, item]);
      }
      return { ok: true, added: item, total: memories.length + 1 };
    }
    const id = (input.id ?? "").trim();
    if (!id) return { ok: false, error: "Il campo id è obbligatorio per action='remove'." };
    const next = memories.filter((m) => m.id !== id);
    const removed = next.length !== memories.length;
    if (removed && ctx.session.purpose !== "eval") {
      await ctx.host.kv.put(KV_KEY, next);
    }
    return { ok: true, removed, id, total: next.length };
  },
});
