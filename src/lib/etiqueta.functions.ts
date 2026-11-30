import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";

const entrada = z.object({ imagem: z.string().startsWith("data:image/").max(8_000_000) });

export type LeituraEtiqueta = { lote: string; serie: string; registroAnvisa: string; erro?: string };

/** Lê lote, série e registro ANVISA na foto da etiqueta de OPME. */
export const lerEtiqueta = createServerFn({ method: "POST" })
  .inputValidator((d) => entrada.parse(d))
  .handler(async ({ data }): Promise<LeituraEtiqueta> => {
    try {
      const r = await generateResponse({
        model: "openai/gpt-6.1-terra",
        instructions: "Você lê etiquetas de OPME (órteses, próteses e materiais especiais) de hospitais brasileiros. Extraia exatamente como impresso o número de lote (LOT), número de série (SN/REF de série) e registro ANVISA (MS/Reg. ANVISA, 11 dígitos). Se um campo não estiver legível ou não existir, devolva string vazia. Nunca invente.",
        input: [{ role: "user", content: [
          { type: "input_text", text: "Extraia os dados desta etiqueta." },
          { type: "input_image", image_url: data.imagem, detail: "high" },
        ] }],
        text: { format: { type: "json_schema", name: "etiqueta", strict: true, schema: {
          type: "object", additionalProperties: false, required: ["lote", "serie", "registroAnvisa"],
          properties: { lote: { type: "string" }, serie: { type: "string" }, registroAnvisa: { type: "string" } },
        } } },
      });
      const p = JSON.parse(r.output.flatMap((o) => (o.type === "message" ? o.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("") || "{}") as Partial<LeituraEtiqueta>;
      return { lote: p.lote ?? "", serie: p.serie ?? "", registroAnvisa: p.registroAnvisa ?? "" };
    } catch (e) {
      console.error("lerEtiqueta", e);
      const msg = e instanceof GatewayError && e.httpStatus === 402 ? "Créditos de IA esgotados." : "Não foi possível ler a etiqueta. Tente outra foto.";
      return { lote: "", serie: "", registroAnvisa: "", erro: msg };
    }
  });
