import { defineHook } from "@grok/agent-sdk/hooks";

const STATS_KEY = "stats:turns:v1";

type TurnStats = {
  completed: number;
  failed: number;
  lastSessionId: string;
  lastEventAt: string;
};

function parseStats(raw: unknown): TurnStats {
  if (typeof raw === "object" && raw !== null) {
    const r = raw as Record<string, unknown>;
    return {
      completed: typeof r.completed === "number" ? r.completed : 0,
      failed: typeof r.failed === "number" ? r.failed : 0,
      lastSessionId: typeof r.lastSessionId === "string" ? r.lastSessionId : "",
      lastEventAt: typeof r.lastEventAt === "string" ? r.lastEventAt : "",
    };
  }
  return { completed: 0, failed: 0, lastSessionId: "", lastEventAt: "" };
}

export default defineHook({
  events: {
    async "turn.completed"(event, ctx) {
      if (ctx.session.purpose === "eval") return;
      const stats = parseStats(await ctx.host.kv.get(STATS_KEY));
      await ctx.host.kv.put(STATS_KEY, {
        completed: stats.completed + 1,
        failed: stats.failed,
        lastSessionId: ctx.session.id,
        lastEventAt: event.at,
      });
    },
    async "turn.failed"(event, ctx) {
      if (ctx.session.purpose === "eval") return;
      const stats = parseStats(await ctx.host.kv.get(STATS_KEY));
      await ctx.host.kv.put(STATS_KEY, {
        completed: stats.completed,
        failed: stats.failed + 1,
        lastSessionId: ctx.session.id,
        lastEventAt: event.at,
      });
    },
  },
});
