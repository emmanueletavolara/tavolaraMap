import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  name: "Gestionale 3D Architetto+Manutentore",
  description:
    "Assistente di Emmanuele Caputo per il gemello digitale 3D della fattoria di Dürnbach 1 (rilievo BEV, ortofoto basemap.at, catasto KG 14126 Kicking, recinzioni, terreno e monitoraggio).",
  model: {
    id: "gemini-4-neon",
    params: [{ id: "reasoning_effort", value: "high" }],
  },
});
