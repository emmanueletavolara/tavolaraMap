import { defineEval, includes } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Valuta un annuncio incompleto con listing_triage, lo marca 'Da verificare' con €/m² e indica il dispositivo consigliato.",
  async test(t) {
    await t.send(
      "Valuta questo annuncio a La Maddalena: id 'lm-01', titolo 'Trilocale centro storico', prezzo 220000 euro, superficie 80 mq, senza classe energetica né piano. Dimmi stato, prezzo al mq, cosa manca e se conviene il ThinkPad X1."
    );
    t.succeeded();
    t.calledTool("listing_triage");
    t.check(t.reply, includes(/Da verificare/i));
    t.check(t.reply, includes(/2\.?750/));
    t.check(t.reply, includes(/ThinkPad/i));
  },
});
