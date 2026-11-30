import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AnaliseConta } from "@/lib/upload-conta";

const analiseSchema = z.object({
  numeroConta: z.string(),
  paciente: z.string(),
  convenio: z.string(),
  procedimento: z.string(),
  totalCobrado: z.number().nullable(),
  resumo: z.string(),
  itens: z.array(z.object({
    descricao: z.string(),
    categoria: z.string(),
    quantidade: z.number().nullable(),
    unidade: z.string(),
    valorUnitario: z.number().nullable(),
    valorTotal: z.number().nullable(),
    pagina: z.number().int().positive().nullable(),
  })),
  alertas: z.array(z.string()),
});

/** Lê somente o arquivo do próprio usuário e guarda a extração estruturada da conta. */
export const analisarConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<AnaliseConta> => {
    const { data: conta, error } = await context.supabase
      .from("contas_enviadas")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error || !conta) throw new Error("Conta enviada não encontrada.");

    await context.supabase.from("contas_enviadas").update({
      status: "processando", erro: null, updated_at: new Date().toISOString(),
    }).eq("id", conta.id);

    try {
      const { data: arquivo, error: erroDownload } = await context.supabase.storage
        .from("contas-hospitalares")
        .download(conta.caminho_arquivo);
      if (erroDownload || !arquivo) throw new Error("Não foi possível abrir o arquivo enviado.");

      const base64 = Buffer.from(await arquivo.arrayBuffer()).toString("base64");
      const documento = `data:${conta.tipo_mime};base64,${base64}`;
      const instrucao = "Extraia fielmente os dados desta conta hospitalar brasileira. Leia todas as páginas. Transcreva os itens cobrados, quantidades, unidades, valores unitários e totais exatamente como estão no documento, sem calcular valores ausentes e sem usar conhecimento externo. Não associe nenhum valor à Brasíndice: a origem dos preços é somente a própria conta. Use string vazia para campos textuais ausentes e null para números ou páginas não identificados. Nos alertas, aponte apenas inconsistências aritméticas ou campos ilegíveis observáveis; não invente divergências clínicas.";

      const r = await generateResponse({
        model: "openai/gpt-6.1-terra",
        instructions: "Você é um auditor de contas hospitalares de convênio. Extração documental fiel é mais importante que completar campos. Nunca invente dados de paciente, itens, quantidades ou preços.",
        input: [{ role: "user", content: conta.tipo_mime === "application/pdf"
          ? [
              { type: "input_text", text: instrucao },
              { type: "input_file", filename: conta.nome_arquivo, file_data: documento },
            ]
          : [
              { type: "input_text", text: instrucao },
              { type: "input_image", image_url: documento, detail: "high" },
            ],
        }],
        text: { format: { type: "json_schema", name: "conta_hospitalar", strict: true, schema: {
          type: "object",
          additionalProperties: false,
          required: ["numeroConta", "paciente", "convenio", "procedimento", "totalCobrado", "resumo", "itens", "alertas"],
          properties: {
            numeroConta: { type: "string" },
            paciente: { type: "string" },
            convenio: { type: "string" },
            procedimento: { type: "string" },
            totalCobrado: { type: ["number", "null"] },
            resumo: { type: "string" },
            itens: { type: "array", items: {
              type: "object",
              additionalProperties: false,
              required: ["descricao", "categoria", "quantidade", "unidade", "valorUnitario", "valorTotal", "pagina"],
              properties: {
                descricao: { type: "string" },
                categoria: { type: "string" },
                quantidade: { type: ["number", "null"] },
                unidade: { type: "string" },
                valorUnitario: { type: ["number", "null"] },
                valorTotal: { type: ["number", "null"] },
                pagina: { type: ["integer", "null"] },
              },
            } },
            alertas: { type: "array", items: { type: "string" } },
          },
        } } },
      });

      const texto = r.output
        .flatMap((o) => (o.type === "message" ? o.content : []))
        .map((c) => (c.type === "output_text" ? c.text : ""))
        .join("");
      const analise = analiseSchema.parse(JSON.parse(texto));
      const { error: erroSalvar } = await context.supabase.from("contas_enviadas").update({
        status: "concluida",
        numero_conta: analise.numeroConta || null,
        paciente: analise.paciente || null,
        convenio: analise.convenio || null,
        procedimento: analise.procedimento || null,
        total_cobrado: analise.totalCobrado,
        analise,
        erro: null,
        updated_at: new Date().toISOString(),
      }).eq("id", conta.id);
      if (erroSalvar) throw erroSalvar;
      return analise;
    } catch (e) {
      console.error("analisarConta", e);
      const mensagem = e instanceof GatewayError && e.httpStatus === 402
        ? "Créditos de IA esgotados. O arquivo continua salvo para uma nova tentativa."
        : "Não foi possível concluir a leitura. O arquivo continua salvo; confira se o documento está legível e tente novamente.";
      await context.supabase.from("contas_enviadas").update({
        status: "erro", erro: mensagem, updated_at: new Date().toISOString(),
      }).eq("id", conta.id);
      throw new Error(mensagem);
    }
  });
