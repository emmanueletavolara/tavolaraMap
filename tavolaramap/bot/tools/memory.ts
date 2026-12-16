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
  "Emmanuele vuole che TavolaraMap lo aiuti a sviluppare un'app con una mappa interattiva di Tavolara (design, backend, automazioni); dopo, l'agente alimenterà l'app con dati dal vivo come meteo, webcam e traghetti, e più avanti servizi ed eventi.",
  "La priorità è sviluppare prima l'app.",
  "Il repository di partenza è github.com/emmanueletavolara/tavolaraMap, un prototipo Expo / React Native con mappa, Esplora e profilo con login Supabase.",
  "Decisione: l'app funziona su web e mobile da un unico codice Expo.",
  "Emmanuele ha scelto un progetto Supabase nuovo e pulito, \"tavolaramap-app\" (regione eu-central-1, piano gratuito), con lo schema iniziale e senza dati di esempio; fornirà lui punti GPS, aree e servizi.",
  "Il catasto terreni è nel database: 358 particelle e 19 fogli, di cui 133 particelle della sola Tavolara; fonte Agenzia delle Entrate, licenza CC-BY 4.0, da citare nell'app.",
  "Emmanuele ha chiesto di cercare stazioni meteo e webcam aperte online, escludendo Olbia città perché troppo lontana e includendo Golfo Aranci e Capo Ceraso.",
  "Dalle webcam e stazioni vicine Emmanuele vuole un'immagine informativa stilizzata in continuo aggiornamento, con storico e allerte meteo.",
  "\"Occhio unico\" è un modello vettoriale unificato dei dati estratti dalle webcam, incentrato sul meteo: cielo, pioggia, nebbia, visibilità, vento, mare e temperatura.",
  "Su una lista di 13 webcam Emmanuele ha fatto togliere le numero 4, 6, 12 e 13.",
  "Emmanuele ha preferito un modello 3D di Tavolara invece di una mappa 2D per l'occhio unico.",
  "L'occhio unico gira sul server (Supabase Edge Function e pg_cron) e si aggiorna ogni 12 ore, alle 8 e alle 20 ora di Roma, su richiesta di Emmanuele.",
  "Infrastruttura scelta: GitHub come fonte unica e Vercel per il sito; Telegram dopo. Emmanuele ha detto: \"Prima solo GitHub e Vercel, Telegram dopo\".",
  "Il sito è online su tavolaramap.vercel.app; tutto il lavoro è nella PR #1 di tavolaraMap, pronta ma non ancora unita (merge) al 16 dicembre 2026.",
  "Ultima richiesta di Emmanuele: aggiungere nella home un pulsante \"Webcam Live\" con la webcam di Tavolara dell'AMP; è stato aggiunto e apre la webcam di Cala Tramontana.",
  "Le immagini delle webcam non vanno salvate né ripubblicate; SkylineWebcams solo incorporato.",
  "Lavoro aperto: unire la PR #1 e poi passare all'integrazione Telegram.",
  "Emmanuele usa un telefono Android e un laptop Lenovo ThinkPad X1.",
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
  query: z.string().optional().describe("Testo da cercare quando action='search'."),
  text: z.string().optional().describe("Nuova memoria da salvare quando action='add'."),
  id: z.string().optional().describe("ID della memoria da rimuovere quando action='remove'."),
});

export default defineTool({
  description: prompt`
    Leggi, cerca, aggiungi o rimuovi memorie persistenti dell'agente TavolaraMap su host.kv.
    Include il seed iniziale importato da OpenBot.
  `,
  inputSchema: InputSchema,
  effect: (input) => (input.action === "list" || input.action === "search" ? "read" : "write"),
  dryRunResult: (input) => ({
    ok: true,
    dryRun: true,
    action: input.action,
  }),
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
      if (!text) {
        return { ok: false, error: "Il campo text è obbligatorio per action='add'." };
      }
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
    if (!id) {
      return { ok: false, error: "Il campo id è obbligatorio per action='remove'." };
    }
    const next = memories.filter((m) => m.id !== id);
    const removed = next.length !== memories.length;
    if (removed && ctx.session.purpose !== "eval") {
      await ctx.host.kv.put(KV_KEY, next);
    }
    return { ok: true, removed, id, total: next.length };
  },
});
