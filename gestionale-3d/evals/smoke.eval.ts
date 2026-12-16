import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Verifica con property_parcels l'appartenenza delle particelle 547/2 e 562 e indica il dispositivo consigliato.",
  async test(t) {
    await t.send(
      "Controlla se le particelle 547/2 e 562 appartengono a Emmanuele o ai vicini e dimmi se conviene usare il ThinkPad X1 o il telefono."
    );
    t.succeeded();
    t.calledTool("property_parcels");
    t.check(t.reply, includes(/547\/2/));
    t.check(t.reply, includes(/562/));
    t.check(t.reply, includes(/ThinkPad/i));
  },
});
