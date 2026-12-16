import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const KV_KEY = "farm:entries:v1";

type FarmEntry = {
  id: string;
  categoria: "cavalle" | "manutenzione" | "terreni" | "collaboratori" | "attrezzatura";
  titolo: string;
  dettagli: string;
  stagione: "primavera" | "estate" | "autunno" | "inverno" | "tutto_l_anno";
  stato: "aperto" | "completato";
  data: string;
};

const HORSES = [
  { nome: "Santa", mantello: "grigia", riparo: "Edificio a ovest della casa (paddock con riparo aperto)" },
  { nome: "Angelina", mantello: "marrone", riparo: "Edificio a ovest della casa (paddock con riparo aperto)" },
  { nome: "Allegra", mantello: "nera", riparo: "Edificio a ovest della casa (paddock con riparo aperto)" },
];

const COLLABORATOR_TEMPLATE = {
  frequenza: "Circa 2 giorni a settimana",
  incarichiFissi: ["pulizia del letame", "fieno", "acqua"],
  variabili: ["persona", "giorno della settimana"],
  integrazioniFuture: ["contatto", "Google Calendar"],
};

function parseEntries(raw: unknown): FarmEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is FarmEntry => {
    if (typeof item !== "object" || item === null) return false;
    const r = item as Record<string, unknown>;
    return typeof r.id === "string" && typeof r.titolo === "string";
  });
}

const InputSchema = z.object({
  action: z.enum(["overview", "list", "add", "complete"]),
  categoria: z
    .enum(["cavalle", "manutenzione", "terreni", "collaboratori", "attrezzatura"])
    .optional(),
  titolo: z.string().optional(),
  dettagli: z.string().optional(),
  stagione: z
    .enum(["primavera", "estate", "autunno", "inverno", "tutto_l_anno"])
    .optional(),
  id: z.string().optional(),
});

export default defineTool({
  description: prompt`
    Consulta il profilo della fattoria di Dürnbach 1 (cavalle Santa, Angelina, Allegra e turni
    collaboratori) e gestisci su host.kv il registro di interventi di manutenzione, terreni e turni.
  `,
  inputSchema: InputSchema,
  effect: (input) => (input.action === "overview" || input.action === "list" ? "read" : "write"),
  dryRunResult: (input) => ({ ok: true, dryRun: true, action: input.action }),
  async execute(input, ctx) {
    const entries = parseEntries(await ctx.host.kv.get(KV_KEY));

    if (input.action === "overview") {
      return {
        property: "Dürnbach 1, 3122 Dunkelsteinerwald (Bassa Austria)",
        pageTitle: "Dürnbach · Gestionale",
        horses: HORSES,
        collaborators: COLLABORATOR_TEMPLATE,
        openEntriesCount: entries.filter((e) => e.stato === "aperto").length,
        entries,
      };
    }

    if (input.action === "list") {
      const filtered = input.categoria
        ? entries.filter((e) => e.categoria === input.categoria)
        : entries;
      return { count: filtered.length, entries: filtered };
    }

    if (input.action === "add") {
      if (!input.categoria || !input.titolo?.trim()) {
        return {
          ok: false,
          error: "Servono categoria e titolo per action='add'.",
        };
      }
      const item: FarmEntry = {
        id: `farm-${Date.now()}`,
        categoria: input.categoria,
        titolo: input.titolo.trim(),
        dettagli: input.dettagli?.trim() ?? "",
        stagione: input.stagione ?? "tutto_l_anno",
        stato: "aperto",
        data: new Date().toISOString().slice(0, 10),
      };
      if (ctx.session.purpose !== "eval") {
        await ctx.host.kv.put(KV_KEY, [...entries, item]);
      }
      return { ok: true, added: item, total: entries.length + 1 };
    }

    const id = (input.id ?? "").trim();
    if (!id) return { ok: false, error: "Il campo id è obbligatorio per action='complete'." };
    let updated = false;
    const next = entries.map((e) => {
      if (e.id === id) {
        updated = true;
        return { ...e, stato: "completato" as const };
      }
      return e;
    });
    if (updated && ctx.session.purpose !== "eval") {
      await ctx.host.kv.put(KV_KEY, next);
    }
    return { ok: true, updated, id };
  },
});
