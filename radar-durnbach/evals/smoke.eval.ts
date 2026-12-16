import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Consulta kairos_notes per trovare i servizi veterinari equini e indica il dispositivo consigliato.",
  async test(t) {
    await t.send(
      "Controlla in KAIROS quali servizi veterinari equini abbiamo già salvati per Santa, Angelina e Allegra, e dimmi se conviene il ThinkPad X1 o il telefono."
    );
    t.succeeded();
    t.calledTool("kairos_notes");
    t.check(t.reply, includes(/Waxenecker|Vetmeduni/i));
    t.check(t.reply, includes(/ThinkPad/i));
  },
});
