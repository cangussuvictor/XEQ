import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";

const entrada = z.object({
  pdf: z.string().startsWith("data:application/pdf;base64,").max(15_000_000),
  medicacoes: z.array(z.string().max(200)).min(1).max(50),
});

export type LeituraAprazamento = { itens: { nome: string; checadasComCarimbo: number; checadasSemCarimbo: number }[]; erro?: string };

/** Lê o prontuário impresso (PDF) e conta, por medicação, os horários aprazados checados com e sem carimbo da técnica. */
export const lerAprazamento = createServerFn({ method: "POST" })
  .inputValidator((d) => entrada.parse(d))
  .handler(async ({ data }): Promise<LeituraAprazamento> => {
    try {
      const r = await generateResponse({
        model: "openai/gpt-6.1-terra",
        instructions: "Você audita prontuários hospitalares brasileiros impressos e escaneados. Na prescrição/folha de aprazamento, cada horário aprazado de uma medicação é confirmado quando está checado (ticado, circulado ou rubricado) e tem o carimbo da técnica de enfermagem responsável. Para cada medicação pedida, conte os horários checados COM carimbo e os checados SEM carimbo, somando todos os dias do documento. Não conte horários não checados. Nunca invente; se a medicação não aparece, devolva 0.",
        input: [{ role: "user", content: [
          { type: "input_text", text: `Medicações a conferir: ${data.medicacoes.join("; ")}. Use exatamente esses nomes na resposta.` },
          { type: "input_file", filename: "prontuario.pdf", file_data: data.pdf },
        ] }],
        text: { format: { type: "json_schema", name: "aprazamento", strict: true, schema: {
          type: "object", additionalProperties: false, required: ["itens"],
          properties: { itens: { type: "array", items: {
            type: "object", additionalProperties: false, required: ["nome", "checadasComCarimbo", "checadasSemCarimbo"],
            properties: { nome: { type: "string" }, checadasComCarimbo: { type: "integer" }, checadasSemCarimbo: { type: "integer" } },
          } } },
        } } },
      });
      const txt = r.output.flatMap((o) => (o.type === "message" ? o.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      const p = JSON.parse(txt || "{}") as Partial<LeituraAprazamento>;
      return { itens: p.itens ?? [] };
    } catch (e) {
      console.error("lerAprazamento", e);
      const erro = e instanceof GatewayError && e.httpStatus === 402 ? "Créditos de IA esgotados." : "Não foi possível ler o prontuário. Tente outro PDF.";
      return { itens: [], erro };
    }
  });
