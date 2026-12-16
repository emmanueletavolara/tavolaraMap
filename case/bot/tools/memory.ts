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
  "CASA (casa-property-intelligence) è il prodotto di Emmanuele per il ciclo di vita di un immobile, con le aree Ricerca, Analisi, Acquisizioni e Proprietà e CASA Assistant.",
  "Emmanuele sta cercando casa a La Maddalena (Sardegna).",
  "Il 16 dicembre 2026 Emmanuele ha congelato l'interfaccia e dato priorità al popolamento del database, partendo dalla sua ricerca a La Maddalena.",
  "Regola di progetto: ogni utente userà filtri, tipi di ricerca e visualizzazioni diversi, quindi i dati devono essere completi e strutturati, non pensati per una sola vista.",
  "Sono stati raccolti 1.174 annunci di case in vendita a La Maddalena, circa 676-700 immobili distinti per via dei doppioni tra agenzie.",
  "Mapillary non è utile per i cartelli \"vendesi\" a La Maddalena: le foto stradali sono del 2016 e coprono solo le strade principali.",
  "Emmanuele ha chiesto di rifare CASA da zero, con un nuovo progetto che prende il posto del vecchio sullo stesso indirizzo casa-property-intelligence.vercel.app.",
  "Il nuovo CASA (React/Vite, nuovo progetto Supabase) è online su casa-property-intelligence.vercel.app; il codice è nella PR #2 di emmanueletavolara/casa-property-intelligence-v2-in e i deploy sono manuali.",
  "Della vecchia interfaccia Emmanuele ha chiesto di prendere solo spunto per le funzioni, riprogettando la grafica.",
  "Ricerca con dati mancanti: un annuncio pertinente con dati mancanti resta visibile come \"Da verificare\" con l'elenco di ciò che manca, per facilitare la richiesta al proprietario.",
  "L'analisi dell'edificio e la mappa degli edifici vanno fatte solo per gli annunci selezionati o seguiti dall'utente, non per tutti gli annunci.",
  "La scheda ha una sezione \"Edificio e zona\" e una \"Panoramica della zona\" (qualità dell'aria, servizi vicini, distanza e tipo di collegamenti, parcheggi, scuole) solo per le case seguite.",
  "Le modifiche nell'app (seguire una casa, cambiare dati, caricare foto, eliminare) richiedono un PIN generale scelto da Emmanuele e verificato dal database; senza PIN si può solo consultare.",
  "Il blocco per troppi PIN sbagliati vale per singolo dispositivo, su richiesta di Emmanuele, con un limite generale più alto contro chi prova tutti i PIN.",
  "La vista predefinita senza login è la classifica \"Migliori offerte\", basata soprattutto sul prezzo al metro quadro (qualità-prezzo).",
  "La vecchia versione del sito è conservata come possibilità di tornare indietro.",
  "Bot Telegram e login multiutente sono moduli futuri rimandati.",
  "Lavori aperti segnalati il 16 dicembre 2026: messaggio di blocco che compare già dal secondo PIN sbagliato, chiave Google per vedere Street View dentro l'app, icone vere.",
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
  query: z.string().optional(),
  text: z.string().optional(),
  id: z.string().optional(),
});

export default defineTool({
  description: prompt`
    Leggi, cerca, aggiungi o rimuovi memorie persistenti dell'agente Case (CASA) su host.kv.
    Include le 19 memorie importate da OpenBot.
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
