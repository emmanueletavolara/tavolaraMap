import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Consulta project_status e riporta i vincoli e i numeri chiave di TavolaraMap in italiano.",
  async test(t) {
    await t.send(
      "Riassumi lo stato del catasto e i vincoli sulle webcam di TavolaraMap usando i tuoi strumenti, e dimmi se conviene il ThinkPad X1 o lo smartphone."
    );
    t.succeeded();
    t.calledTool("project_status");
    t.check(t.reply, includes(/358|CC-BY 4\.0/i));
    t.check(t.reply, includes(/ThinkPad/i));
  },
});
