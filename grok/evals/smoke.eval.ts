import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Consulta farm_log per riepilogare le tre cavalle e gli incarichi dei collaboratori, indicando il dispositivo consigliato.",
  async test(t) {
    await t.send(
      "Dammi il riepilogo delle tre cavalle e degli incarichi fissi dei collaboratori usando il registro della fattoria, e dimmi se conviene il ThinkPad X1 o lo smartphone."
    );
    t.succeeded();
    t.calledTool("farm_log");
    t.check(t.reply, includes(/Santa/i));
    t.check(t.reply, includes(/Angelina/i));
    t.check(t.reply, includes(/Allegra/i));
    t.check(t.reply, includes(/ThinkPad/i));
  },
});
