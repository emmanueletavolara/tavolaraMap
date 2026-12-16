import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const KV_KEY = "kairos:entities:v1";

type KairosEntity = {
  id: string;
  tipo: "luogo" | "attivita" | "servizio" | "evento" | "formazione" | "offerta" | "astronomia";
  titolo: string;
  zona: string;
  descrizione: string;
  gratuito: boolean;
  prezzo: string;
  quando: string;
  fonte_url: string;
  data_verifica: string;
  affidabilita: "alta" | "media" | "bassa";
  stato: "attivo" | "concluso" | "scaduto";
};

const SEED_ENTITIES: KairosEntity[] = [
  {
    id: "servizio-vet-waxenecker",
    tipo: "servizio",
    titolo: "Dr. Franz Josef Waxenecker — Veterinario equino (Karlstetten)",
    zona: "Karlstetten (6,3 km da Dürnbach 1)",
    descrizione: "Veterinario equino più vicino per Santa, Angelina e Allegra.",
    gratuito: false,
    prezzo: "Su tariffario veterinario",
    quando: "Su appuntamento",
    fonte_url: "https://www.tieraerztekammer.at/",
    data_verifica: "2026-12-16",
    affidabilita: "alta",
    stato: "attivo",
  },
  {
    id: "servizio-vetmeduni-wien",
    tipo: "servizio",
    titolo: "Clinica equina Vetmeduni Vienna (emergenze h24)",
    zona: "Vienna",
    descrizione: "Pronto soccorso equino 24 ore su 24 per emergenze cavalli.",
    gratuito: false,
    prezzo: "Tariffario clinica universitaria",
    quando: "H24",
    fonte_url: "https://www.vetmeduni.ac.at/pferdeklinik",
    data_verifica: "2026-12-16",
    affidabilita: "alta",
    stato: "attivo",
  },
];

function parseEntities(raw: unknown): KairosEntity[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((item): item is KairosEntity => {
    if (typeof item !== "object" || item === null) return false;
    const r = item as Record<string, unknown>;
    return (
      typeof r.id === "string" &&
      typeof r.titolo === "string" &&
      typeof r.fonte_url === "string" &&
      typeof r.data_verifica === "string"
    );
  });
}

const InputSchema = z.object({
  action: z.enum(["list", "search", "upsert", "mark_status"]),
  tipo: z
    .enum(["luogo", "attivita", "servizio", "evento", "formazione", "offerta", "astronomia"])
    .optional(),
  onlyFree: z.boolean().optional(),
  query: z.string().optional(),
  entity: z
    .object({
      id: z.string().min(2),
      tipo: z.enum([
        "luogo",
        "attivita",
        "servizio",
        "evento",
        "formazione",
        "offerta",
        "astronomia",
      ]),
      titolo: z.string().min(2),
      zona: z.string().min(2),
      descrizione: z.string().min(2),
      gratuito: z.boolean(),
      prezzo: z.string(),
      quando: z.string(),
      fonte_url: z.string().url(),
      data_verifica: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      affidabilita: z.enum(["alta", "media", "bassa"]),
      stato: z.enum(["attivo", "concluso", "scaduto"]).default("attivo"),
    })
    .optional(),
  id: z.string().optional(),
  stato: z.enum(["attivo", "concluso", "scaduto"]).optional(),
});

export default defineTool({
  description: prompt`
    Gestisci le entità verificate di KAIROS (luoghi, attività, servizi, eventi, formazione,
    offerte, astronomia) su host.kv. Impone fonte_url, data_verifica (YYYY-MM-DD) e affidabilita.
  `,
  inputSchema: InputSchema,
  effect: (input) => (input.action === "list" || input.action === "search" ? "read" : "write"),
  dryRunResult: (input) => ({ ok: true, dryRun: true, action: input.action }),
  async execute(input, ctx) {
    const stored = parseEntities(await ctx.host.kv.get(KV_KEY));
    const entities = stored ?? [...SEED_ENTITIES];

    if (input.action === "list") {
      const filtered = entities.filter((e) => {
        if (input.tipo && e.tipo !== input.tipo) return false;
        if (input.onlyFree && !e.gratuito) return false;
        return true;
      });
      return {
        areaReference: "Dürnbach 1, 3122 Dunkelsteinerwald (Melk, St. Pölten, Krems/Wachau, Vienna)",
        baselineV2Stats: { entities: 537, relations: 984 },
        count: filtered.length,
        entities: filtered,
      };
    }

    if (input.action === "search") {
      const q = (input.query ?? "").trim().toLowerCase();
      const matches = entities.filter((e) => {
        if (input.tipo && e.tipo !== input.tipo) return false;
        if (input.onlyFree && !e.gratuito) return false;
        if (!q) return true;
        return (
          e.titolo.toLowerCase().includes(q) ||
          e.zona.toLowerCase().includes(q) ||
          e.descrizione.toLowerCase().includes(q)
        );
      });
      return { query: q, count: matches.length, entities: matches };
    }

    if (input.action === "upsert") {
      if (!input.entity) {
        return { ok: false, error: "Il campo entity è obbligatorio per action='upsert'." };
      }
      const next = [
        ...entities.filter((e) => e.id !== input.entity!.id),
        input.entity,
      ];
      if (ctx.session.purpose !== "eval") {
        await ctx.host.kv.put(KV_KEY, next);
      }
      return { ok: true, upserted: input.entity, total: next.length };
    }

    if (!input.id || !input.stato) {
      return { ok: false, error: "Servono id e stato per action='mark_status'." };
    }
    let updated = false;
    const next = entities.map((e) => {
      if (e.id === input.id) {
        updated = true;
        return { ...e, stato: input.stato! };
      }
      return e;
    });
    if (updated && ctx.session.purpose !== "eval") {
      await ctx.host.kv.put(KV_KEY, next);
    }
    return { ok: true, updated, id: input.id, stato: input.stato };
  },
});
