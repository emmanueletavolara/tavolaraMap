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
  "Emmanuele Caputo vive in una piccola fattoria a Dürnbach 1, 3122 Dunkelsteinerwald (Bassa Austria).",
  "Emmanuele ha tre cavalle: Santa (grigia), Angelina (marrone) e Allegra (nera).",
  "Emmanuele usa un telefono Android e un laptop Lenovo ThinkPad X1.",
  "Con ogni richiesta Emmanuele vuole sapere se e quando conviene usare il suo desktop, un Lenovo ThinkPad X1, invece del telefono Android.",
  "Emmanuele vuole essere avvisato sempre se una singola richiesta supera il 10% dei suoi crediti, con un suggerimento per alleggerire il compito.",
  "Il modello 3D della proprietà e il gestionale sono nella Page \"Dürnbach · Gestionale\".",
  "Emmanuele ha chiesto di riprogettare il gestionale con il modello 3D, mantenendo solo il modello 3D.",
  "Emmanuele vuole un gestionale che consideri cavalli, manutenzione, terreni, collaboratori esterni (pulizia del letame, fieno e acqua), manutenzione minima dell'attrezzatura, valutazione e visualizzazione delle modifiche, condizioni estate/inverno e divisione dei lavori in primavera/autunno.",
  "I collaboratori esterni hanno incarichi fissi circa due giorni a settimana; cambiano solo la persona e il giorno. Emmanuele vorrebbe collegarli a un contatto e al calendario.",
  "Emmanuele ha mandato foto della proprietà e prevede di mandare video e foto per dettagli e interni.",
  "Emmanuele ha confermato che il riparo dei cavalli è l'edificio a ovest della casa e che la foto del cortile è stata scattata dall'ala nord verso sud.",
  "Il 16 dicembre 2026 due video inviati da Emmanuele non sono arrivati; gli è stato chiesto di rimandarli uno alla volta.",
  "Su richiesta di Emmanuele, Grok ha creato l'agente Radar Dürnbach per monitorare i dintorni fino a Vienna e gli avvenimenti importanti di Austria e Italia.",
  "Emmanuele ha chiesto di aggiungere skill utili; sono stati proposti Google Calendar e Google Drive, da collegare.",
  "La routine \"Sentinella meteo cavalli Dürnbach\" (ogni giorno verso le 18) è stata creata da Grok di propria iniziativa; più tardi Grok ha segnalato che rischia di duplicare Radar Dürnbach e ha proposto di toglierla, ma Emmanuele non ha risposto.",
  "Emmanuele ha chiesto consigli migliori e meno scontati, cioè cose a cui non ha pensato, invece di azioni fatte al posto suo.",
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
    Leggi, cerca, aggiungi o rimuovi memorie persistenti dell'agente Grok su host.kv.
    Include le 16 memorie importate da OpenBot.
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
