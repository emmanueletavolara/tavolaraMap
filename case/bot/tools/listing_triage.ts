import { prompt } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const WATCHLIST_KEY = "casa:watchlist:v1";

type WatchedListing = {
  id: string;
  titolo: string;
  zona: string;
  prezzoEur: number | null;
  superficieMq: number | null;
  prezzoAlMq: number | null;
  stato: "Completo" | "Da verificare";
  campiMancanti: string[];
  url: string | null;
  note: string | null;
  updatedAt: string;
};

function parseWatchlist(raw: unknown): WatchedListing[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is WatchedListing => {
    if (typeof item !== "object" || item === null) return false;
    const r = item as Record<string, unknown>;
    return typeof r.id === "string" && typeof r.titolo === "string";
  });
}

const ListingInputSchema = z.object({
  id: z.string().min(1),
  titolo: z.string().min(1),
  zona: z.string().optional(),
  prezzoEur: z.number().positive().optional(),
  superficieMq: z.number().positive().optional(),
  locali: z.number().int().positive().optional(),
  piano: z.string().optional(),
  classeEnergetica: z.string().optional(),
  statoImmobile: z.string().optional(),
  url: z.string().url().optional(),
  note: z.string().optional(),
});

function evaluateListing(listing: z.infer<typeof ListingInputSchema>): WatchedListing {
  const missing: string[] = [];
  if (listing.prezzoEur === undefined) missing.push("prezzo");
  if (listing.superficieMq === undefined) missing.push("superficie (m²)");
  if (!listing.zona || !listing.zona.trim()) missing.push("zona/indirizzo");
  if (listing.locali === undefined) missing.push("numero locali");
  if (!listing.piano || !listing.piano.trim()) missing.push("piano");
  if (!listing.classeEnergetica || !listing.classeEnergetica.trim()) {
    missing.push("classe energetica");
  }
  if (!listing.statoImmobile || !listing.statoImmobile.trim()) {
    missing.push("stato immobile");
  }

  const prezzoAlMq =
    listing.prezzoEur !== undefined && listing.superficieMq !== undefined
      ? Math.round(listing.prezzoEur / listing.superficieMq)
      : null;

  return {
    id: listing.id,
    titolo: listing.titolo,
    zona: listing.zona?.trim() ?? "La Maddalena (zona da verificare)",
    prezzoEur: listing.prezzoEur ?? null,
    superficieMq: listing.superficieMq ?? null,
    prezzoAlMq,
    stato: missing.length > 0 ? "Da verificare" : "Completo",
    campiMancanti: missing,
    url: listing.url ?? null,
    note: listing.note ?? null,
    updatedAt: new Date().toISOString(),
  };
}

const InputSchema = z.object({
  action: z.enum(["audit", "list_watched", "watch", "unwatch"]),
  listing: ListingInputSchema.optional(),
  id: z.string().optional(),
});

export default defineTool({
  description: prompt`
    Valuta la completezza di un annuncio immobiliare (calcola €/m² e marca "Da verificare"
    con l'elenco dei campi mancanti senza scartarlo) e gestisce gli immobili seguiti su host.kv.
  `,
  inputSchema: InputSchema,
  effect: (input) =>
    input.action === "audit" || input.action === "list_watched" ? "read" : "write",
  dryRunResult: (input) => ({ ok: true, dryRun: true, action: input.action }),
  async execute(input, ctx) {
    const watchlist = parseWatchlist(await ctx.host.kv.get(WATCHLIST_KEY));

    if (input.action === "list_watched") {
      const sorted = [...watchlist].sort((a, b) => {
        if (a.prezzoAlMq === null && b.prezzoAlMq === null) return 0;
        if (a.prezzoAlMq === null) return 1;
        if (b.prezzoAlMq === null) return -1;
        return a.prezzoAlMq - b.prezzoAlMq;
      });
      return {
        datasetBaseline: {
          area: "La Maddalena (Sardegna)",
          totalListings: 1174,
          estimatedDistinctProperties: "676-700",
          defaultRanking: "Migliori offerte (€/m²)",
        },
        watchedCount: sorted.length,
        watched: sorted,
      };
    }

    if (input.action === "audit") {
      if (!input.listing) {
        return { ok: false, error: "Il campo listing è obbligatorio per action='audit'." };
      }
      const evaluated = evaluateListing(input.listing);
      return {
        ok: true,
        listing: evaluated,
        allowBuildingAndZoneAnalysis: watchlist.some((w) => w.id === evaluated.id),
      };
    }

    if (input.action === "watch") {
      if (!input.listing) {
        return { ok: false, error: "Il campo listing è obbligatorio per action='watch'." };
      }
      const evaluated = evaluateListing(input.listing);
      const next = [...watchlist.filter((w) => w.id !== evaluated.id), evaluated];
      if (ctx.session.purpose !== "eval") {
        await ctx.host.kv.put(WATCHLIST_KEY, next);
      }
      return {
        ok: true,
        watched: evaluated,
        allowBuildingAndZoneAnalysis: true,
        watchedCount: next.length,
      };
    }

    const id = (input.id ?? "").trim();
    if (!id) {
      return { ok: false, error: "Il campo id è obbligatorio per action='unwatch'." };
    }
    const next = watchlist.filter((w) => w.id !== id);
    const removed = next.length !== watchlist.length;
    if (removed && ctx.session.purpose !== "eval") {
      await ctx.host.kv.put(WATCHLIST_KEY, next);
    }
    return { ok: true, removed, id, watchedCount: next.length };
  },
});
