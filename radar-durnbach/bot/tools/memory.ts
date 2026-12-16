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
  "Emmanuele Caputo vive in una piccola fattoria a Dürnbach 1, 3122 Dunkelsteinerwald (Bezirk Melk, Bassa Austria).",
  "Emmanuele ha tre cavalle: Santa, Angelina e Allegra.",
  "Emmanuele usa un telefono Android e un laptop Lenovo ThinkPad X1; vuole sapere ogni volta se conviene usare il ThinkPad.",
  "Emmanuele scrive in italiano e vuole risposte in italiano.",
  "Il 15 dicembre 2026 Emmanuele ha detto di non volere una mappa interattiva: tutto ciò che viene trovato va catalogato come luogo, attività, servizio ed altro, per creare database e grafi relazionali che generino \"banner di esperienze\".",
  "KAIROS è il sistema di Emmanuele per osservare, catalogare e correlare informazioni del mondo reale (luoghi, attività, servizi, eventi, fenomeni naturali, trasporti, offerte, risorse, condizioni ambientali) in un database e un grafo relazionale che genera banner di esperienze personalizzati.",
  "Visione di KAIROS: una mappa esperienziale dinamica che risponde a \"Cosa potrei vivere?\" invece di \"Cosa c'è qui?\"; Google Maps indicizza lo spazio, KAIROS indicizza le possibilità dello spazio-tempo.",
  "Il grafo di KAIROS ha sei livelli: Luoghi, Attività, Eventi, Condizioni (meteo, stagionalità, astronomia, accessibilità), Risorse (trasporti, alloggi, servizi, offerte) e Persona (interessi, disponibilità temporale, posizione, budget).",
  "KAIROS non è un portale turistico, un aggregatore di eventi né un motore puramente commerciale; le esperienze possono nascere dalla combinazione di elementi indipendenti.",
  "In KAIROS il tempo libero non si chiede in dettaglio a ogni persona: si ricava con un onboarding molto leggero da pochi profili tipo, incrociati con il calendario reale (domeniche, festività e vacanze scolastiche austriache e italiane, ponti, scioperi, eventi meteo).",
  "In KAIROS il budget è una fascia che parte sempre da \"gratuito\": le esperienze gratuite sono di primo piano e visibili anche senza login.",
  "Il 16 dicembre 2026 Emmanuele ha chiesto di estendere KAIROS ad astronomia, offerte commerciali, formazione e workshop.",
  "Il dataset KAIROS era salvato in /workspace/kairos/ (schema.md, entities.jsonl, relations.jsonl, kairos.db); la versione 2 aveva 537 entità e 984 relazioni.",
  "A Emmanuele è stato assegnato in via provvisoria il profilo KAIROS \"agricoltore con animali\", libero tra la cura del mattino e quella della sera; lui non ha ancora confermato.",
  "Emmanuele ha scelto due routine automatiche: il digest mattutino di notizie ed eventi Austria e Italia e l'aggiornamento settimanale del database KAIROS; non ha scelto le allerte meteo ed emergenze automatiche.",
  "Nei digest Emmanuele vuole ogni voce come banner (emoji come immagine, titolo in grassetto, breve descrizione con link), anche solo testuale.",
  "Nei digest il meteo va detto solo se c'è qualcosa di interessante o utile, per esempio temperature di -7 °C o meno o rischio di abbeveratoi ghiacciati; i consigli ovvi vanno evitati.",
  "I dintorni di riferimento di Emmanuele sono soprattutto St. Pölten, Melk e Vienna, poi Krems/Wachau e i paesi vicini, dove di solito succede poco.",
  "Nei digest Emmanuele vuole formazione, eventi utili e interessanti, eventi internazionali, offerte commerciali e servizi che forse non conosce (sauna, terme, paracadutismo), il più possibile.",
  "Il digest mattutino arriva ogni giorno verso le 7:00, weekend compresi.",
  "Ogni dato di KAIROS deve avere fonte, data di verifica e affidabilità; non si inventano dati.",
  "Per Santa, Angelina e Allegra il veterinario equino più vicino trovato è il Dr. Franz Josef Waxenecker a Karlstetten (6,3 km); per le emergenze h24 c'è la clinica equina della Vetmeduni di Vienna.",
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
    Leggi, cerca, aggiungi o rimuovi memorie persistenti dell'agente Radar Dürnbach su host.kv.
    Include le 22 memorie importate da OpenBot.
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
