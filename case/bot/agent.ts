import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "Case",
  description:
    "Assistente di Emmanuele Caputo per CASA (casa-property-intelligence): app immobiliare React/Vite + Supabase popolata con gli annunci in vendita a La Maddalena.",
  model: {
    id: "gemini-4-neon",
    params: [{ id: "reasoning_effort", value: "high" }],
  },
});
