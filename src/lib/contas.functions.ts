import { createServerFn } from "@tanstack/react-start";
import type { Json } from "@/integrations/supabase/types";
import { z } from "zod";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { juntarLeituras, tiposDocumento, tiposItem, type LeituraDocumental } from "@/lib/auditoria-documental";
import { consolidarLeituras, dividirEmLotes, type AnaliseConta } from "@/lib/upload-conta";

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

type ConteudoDocumento =
  | { type: "input_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string }
  | { type: "input_image"; image_url: string; detail: "high" };

/** Lê somente os arquivos do próprio usuário e guarda uma única extração consolidada da conta. */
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
      const { data: arquivos, error: erroLista } = await context.supabase
        .from("arquivos_conta")
        .select("*")
        .eq("conta_id", conta.id)
        .order("ordem", { ascending: true });
      if (erroLista) throw new Error("Não foi possível localizar os arquivos da conta.");

      // Compatibilidade com contas criadas antes da separação dos arquivos.
      const documentos = arquivos && arquivos.length > 0 ? arquivos : [{
        nome_arquivo: conta.nome_arquivo,
        caminho_arquivo: conta.caminho_arquivo,
        tipo_mime: conta.tipo_mime,
      }];
      const lotes = dividirEmLotes(documentos);
      const lerLote = async (lote: typeof documentos, n: number): Promise<AnaliseConta> => {
      const inicio = n * lotes[0]!.length;
      const conteudo: ConteudoDocumento[] = [{
        type: "input_text",
        text: `Esta é a parte ${n + 1} de ${lotes.length} de uma única conta hospitalar fechada (arquivos ${inicio + 1} a ${inicio + lote.length} de ${documentos.length}). Analise os arquivos desta parte em conjunto. As fotos podem representar páginas diferentes ou partes sobrepostas da mesma página: não duplique itens repetidos e não some cabeçalhos ou totais parciais como se fossem novas cobranças. Extraia fielmente os dados desta conta hospitalar brasileira. Transcreva os itens cobrados, quantidades, unidades, valores unitários e totais exatamente como estão nos documentos, sem calcular valores ausentes e sem usar conhecimento externo. Preencha totalCobrado somente se o total final da conta aparecer nesta parte; caso contrário use null. Cabeçalho (paciente, convênio, número) só se visível nesta parte. Não associe nenhum valor à Brasíndice: a origem dos preços é somente a própria conta. Use string vazia para campos textuais ausentes e null para números ou páginas não identificados. Nos alertas, aponte apenas inconsistências aritméticas ou campos ilegíveis observáveis; não invente divergências clínicas.`,
      }];

      for (const [j, arquivo] of lote.entries()) {
        const indice = inicio + j;
        const { data: blob, error: erroDownload } = await context.supabase.storage
          .from("contas-hospitalares")
          .download(arquivo.caminho_arquivo);
        if (erroDownload || !blob) {
          throw new Error(`Não foi possível abrir o arquivo ${arquivo.nome_arquivo}.`);
        }

        const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
        const documento = `data:${arquivo.tipo_mime};base64,${base64}`;
        conteudo.push({
          type: "input_text",
          text: `Arquivo ${indice + 1} de ${documentos.length}: ${arquivo.nome_arquivo}`,
        });
        if (arquivo.tipo_mime === "application/pdf") {
          conteudo.push({ type: "input_file", filename: arquivo.nome_arquivo, file_data: documento });
        } else {
          conteudo.push({ type: "input_image", image_url: documento, detail: "high" });
        }
      }

      const r = await generateResponse({
        model: "openai/gpt-6.1-terra",
        instructions: "Você é um auditor de contas hospitalares de convênio. Extração documental fiel e consolidada é mais importante que completar campos. Nunca invente dados de paciente, itens, quantidades ou preços. Reúna todos os arquivos em uma única conta, sem duplicar itens que aparecem em mais de uma foto.",
        input: [{ role: "user", content: conteudo }],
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
      return analiseSchema.parse(JSON.parse(texto));
      };
      const partes: AnaliseConta[] = [];
      // Duas partes por vez: evita estourar memória/tempo com contas de muitas fotos.
      for (let n = 0; n < lotes.length; n += 2) {
        partes.push(...await Promise.all(lotes.slice(n, n + 2).map((l, k) => lerLote(l, n + k))));
      }
      const analise = lotes.length === 1 ? partes[0]! : consolidarLeituras(partes);
      const { error: erroSalvar } = await context.supabase.from("contas_enviadas").update({
        status: "concluida",
        numero_conta: analise.numeroConta || null,
        paciente: analise.paciente || null,
        convenio: analise.convenio || null,
        procedimento: analise.procedimento || null,
        total_cobrado: analise.totalCobrado,
        analise: analise as unknown as Json,
        erro: null,
        updated_at: new Date().toISOString(),
      }).eq("id", conta.id);
      if (erroSalvar) throw erroSalvar;
      return analise;
    } catch (e) {
      console.error("analisarConta", e);
      const mensagem = e instanceof GatewayError && e.httpStatus === 402
        ? "Créditos de IA esgotados. Todos os arquivos continuam salvos para uma nova tentativa."
        : "Não foi possível concluir a leitura consolidada. Todos os arquivos continuam salvos; confira se estão legíveis e tente novamente.";
      await context.supabase.from("contas_enviadas").update({
        status: "erro", erro: mensagem, updated_at: new Date().toISOString(),
      }).eq("id", conta.id);
      throw new Error(mensagem);
    }
  });

const registroSchema = z.object({
  documento: z.enum(tiposDocumento), item: z.string(), tipoItem: z.enum(tiposItem),
  quantidade: z.number().nullable(), unidade: z.string(), valorUnitario: z.number().nullable(),
  lote: z.string(), serie: z.string(), registroAnvisa: z.string(),
});
const leituraSchema = z.object({
  paciente: z.string(), convenio: z.string(), procedimento: z.string(),
  documentos: z.array(z.object({ arquivo: z.number().int(), tipo: z.enum(tiposDocumento), observacao: z.string() })),
  registros: z.array(registroSchema),
  falhasObservadas: z.array(z.string()),
});

const str = { type: "string" } as const;
const numOuNulo = { type: ["number", "null"] } as const;

/** Identifica cada folha (descrição cirúrgica, ficha anestésica, farmácia, prescrição, conta…) e o que cada uma registra. */
export const lerDocumentosConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<LeituraDocumental> => {
    const { data: arquivos, error } = await context.supabase
      .from("arquivos_conta").select("*").eq("conta_id", data.id).order("ordem", { ascending: true });
    if (error || !arquivos?.length) throw new Error("Arquivos do envio não encontrados.");
    const lotes = dividirEmLotes(arquivos);
    const lerLote = async (lote: typeof arquivos, n: number): Promise<LeituraDocumental> => {
      const inicio = n * lotes[0]!.length;
      const conteudo: ConteudoDocumento[] = [{ type: "input_text", text:
        `Parte ${n + 1} de ${lotes.length} dos documentos de UM paciente (arquivos ${inicio + 1} a ${inicio + lote.length} de ${arquivos.length}). ` +
        `Para cada arquivo, identifique o tipo de documento: Conta (conta hospitalar com valores), Gasto de sala, Descrição cirúrgica, Ficha anestésica, Farmácia (dispensação), Ficha de enfermagem, OPME (registro da ala de OPME), Etiqueta OPME, Prescrição, Checagem/aprazamento (horários checados com carimbo da técnica), Evolução, Nutrição, Fisioterapia, Exames, Outro. ` +
        `Depois liste em registros TUDO que cada documento registra como usado, administrado, dispensado, implantado, realizado ou cobrado: medicamentos, anestésicos, fios, materiais, OPME, dietas, gases, exames, procedimentos, taxas e diárias. Um registro por item por documento, com a quantidade total daquele documento. ` +
        `Em "item" use um nome padronizado igual em todos os documentos: princípio ativo para medicamentos (ex.: "FENTANIL"), nome genérico com medida para materiais (ex.: "TROCATER 10MM", "CLIP HEMOLOK"). ` +
        `Na Descrição cirúrgica, liste cada material, OPME, fio e anestésico citado no texto. Em Checagem/aprazamento conte só horários checados com carimbo. Em Prescrição calcule a quantidade pela dose e pelos horários (ex.: 12/12h por 5 dias = 10). ` +
        `valorUnitario só quando impresso (normalmente na Conta). Lote, série e registro ANVISA só se legíveis (etiquetas). Use string vazia e null quando ausente. ` +
        `Em falhasObservadas aponte rasuras, campos ilegíveis, falta de carimbo/assinatura ou itens citados sem quantidade. Não invente nada.` }];
      for (const [j, a] of lote.entries()) {
        const { data: blob, error: e } = await context.supabase.storage.from("contas-hospitalares").download(a.caminho_arquivo);
        if (e || !blob) throw new Error(`Não foi possível abrir o arquivo ${a.nome_arquivo}.`);
        const url = `data:${a.tipo_mime};base64,${Buffer.from(await blob.arrayBuffer()).toString("base64")}`;
        conteudo.push({ type: "input_text", text: `Arquivo ${inicio + j + 1}: ${a.nome_arquivo}` });
        conteudo.push(a.tipo_mime === "application/pdf"
          ? { type: "input_file", filename: a.nome_arquivo, file_data: url }
          : { type: "input_image", image_url: url, detail: "high" });
      }
      const r = await generateResponse({
        model: "openai/gpt-6.1-terra",
        instructions: "Você é auditor de contas hospitalares de convênio. Leia cada folha do prontuário e da conta com fidelidade; nunca invente itens, quantidades ou preços.",
        input: [{ role: "user", content: conteudo }],
        text: { format: { type: "json_schema", name: "documentos_paciente", strict: true, schema: {
          type: "object", additionalProperties: false,
          required: ["paciente", "convenio", "procedimento", "documentos", "registros", "falhasObservadas"],
          properties: {
            paciente: str, convenio: str, procedimento: str,
            documentos: { type: "array", items: { type: "object", additionalProperties: false, required: ["arquivo", "tipo", "observacao"],
              properties: { arquivo: { type: "integer" }, tipo: { type: "string", enum: [...tiposDocumento] }, observacao: str } } },
            registros: { type: "array", items: { type: "object", additionalProperties: false,
              required: ["documento", "item", "tipoItem", "quantidade", "unidade", "valorUnitario", "lote", "serie", "registroAnvisa"],
              properties: { documento: { type: "string", enum: [...tiposDocumento] }, item: str, tipoItem: { type: "string", enum: [...tiposItem] },
                quantidade: numOuNulo, unidade: str, valorUnitario: numOuNulo, lote: str, serie: str, registroAnvisa: str } } },
            falhasObservadas: { type: "array", items: str },
          },
        } } },
      });
      const texto = r.output.flatMap((o) => (o.type === "message" ? o.content : [])).map((c) => (c.type === "output_text" ? c.text : "")).join("");
      return leituraSchema.parse(JSON.parse(texto));
    };
    try {
      const partes: LeituraDocumental[] = [];
      for (let n = 0; n < lotes.length; n += 2) partes.push(...await Promise.all(lotes.slice(n, n + 2).map((l, k) => lerLote(l, n + k))));
      const leitura = juntarLeituras(partes);
      const { error: e } = await context.supabase.from("contas_enviadas")
        .update({ auditoria_documental: { leitura, em: new Date().toISOString() } as unknown as Json }).eq("id", data.id);
      if (e) throw e;
      return leitura;
    } catch (e) {
      console.error("lerDocumentosConta", e);
      throw new Error(e instanceof GatewayError && e.httpStatus === 402
        ? "Créditos de IA esgotados. Os arquivos continuam salvos."
        : "Não foi possível conferir os documentos. Os arquivos continuam salvos; tente novamente.");
    }
  });
