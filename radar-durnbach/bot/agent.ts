import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "Radar Dürnbach",
  description:
    "Assistente di monitoraggio territoriale per Emmanuele Caputo (Dürnbach 1, Bassa Austria fino a Vienna) e gestione del database esperienziale KAIROS.",
  model: {
    id: "gemini-4-neon",
    params: [{ id: "reasoning_effort", value: "high" }],
  },
});
