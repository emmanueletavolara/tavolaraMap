import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "Grok",
  description:
    "Assistente personale di Emmanuele Caputo per la fattoria di Dürnbach 1, le tre cavalle (Santa, Angelina, Allegra), la manutenzione, i collaboratori esterni e i progetti digitali.",
  model: {
    id: "gemini-4-neon",
    params: [{ id: "reasoning_effort", value: "high" }],
  },
});
