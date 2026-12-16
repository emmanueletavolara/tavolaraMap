import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "TavolaraMap",
  description:
    "Assistente di Emmanuele Caputo per lo sviluppo dell'app mappa interattiva di Tavolara (Expo/React Native, Supabase, Vercel, meteo Occhio Unico, catasto e vista 3D).",
  model: {
    id: "gemini-4-neon",
    params: [{ id: "reasoning_effort", value: "high" }],
  },
});
