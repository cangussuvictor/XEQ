import { z } from "zod";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";
import type { AnaliseConta } from "@/lib/upload-conta";
import { tiposDocumento, tiposItem, type LeituraDocumental } from "@/lib/auditoria-documental";
import { erro } from "@/modules/shared/erros";
import type { LeitorIA, ParteParaLeitura } from "@/modules/document-management/application/ports";

/** AI Processing: único ponto que conversa com o AI Gateway. Saída sempre validada por schema antes de sair daqui. */
export const MODELO = "openai/gpt-6.1-terra" as const;
/** Mude ao alterar qualquer prompt: fica gravado em cada conferência. */
export const VERSAO_PROMPT = "2026-11-30.1";

type Conteudo =
  | { type: "input_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string }
  | { type: "input_image"; image_url: string; detail: "high" };

export const analiseSchema = z.object({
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

const registroSchema = z.object({
  documento: z.enum(tiposDocumento), item: z.string(), tipoItem: z.enum(tiposItem),
  quantidade: z.number().nullable(), unidade: z.string(), valorUnitario: z.number().nullable(),
  lote: z.string(), serie: z.string(), registroAnvisa: z.string(),
});
export const leituraSchema = z.object({
  paciente: z.string(), convenio: z.string(), procedimento: z.string(),
  documentos: z.array(z.object({ arquivo: z.number().int(), tipo: z.enum(tiposDocumento), observacao: z.string() })),
  registros: z.array(registroSchema),
  falhasObservadas: z.array(z.string()),
});

const str = { type: "string" } as const;
const numOuNulo = { type: ["number", "null"] } as const;

function anexos(p: ParteParaLeitura): Conteudo[] {
  return p.arquivos.flatMap((a, j): Conteudo[] => [
    { type: "input_text", text: `Arquivo ${p.primeiroArquivo + j} de ${p.totalArquivos}: ${a.nome}` },
    a.mime === "application/pdf" ? { type: "input_file", filename: a.nome, file_data: a.dataUrl } : { type: "input_image", image_url: a.dataUrl, detail: "high" },
  ]);
}

export const textoDaResposta = (r: { output: readonly { type: string; content?: readonly { type: string; text?: string }[] }[] }) =>
  r.output.flatMap((o) => (o.type === "message" ? o.content ?? [] : [])).map((c) => (c.type === "output_text" ? c.text ?? "" : "")).join("");

/** Converte falhas do gateway e respostas fora do contrato em erros padronizados. */
export async function chamarIA<T>(schema: z.ZodType<T>, chamada: () => Promise<{ output: readonly { type: string; content?: readonly { type: string; text?: string }[] }[] }>): Promise<T> {
  let r;
  try { r = await chamada(); }
  catch (e) { throw e instanceof GatewayError && e.httpStatus === 402 ? erro("CREDITOS_IA", undefined, e) : erro("FALHA_IA", undefined, e); }
  const p = schema.safeParse((() => { try { return JSON.parse(textoDaResposta(r)); } catch { return null; } })());
  if (!p.success) throw erro("FALHA_IA", "A IA devolveu uma leitura fora do formato esperado. Tente novamente.", p.error);
  return p.data;
}

export const leitorGateway: LeitorIA = {
  modelo: MODELO,
  versaoPrompt: VERSAO_PROMPT,
  lerParteConta: (p) => chamarIA<AnaliseConta>(analiseSchema, () => generateResponse({
    model: MODELO,
    instructions: "Você é um auditor de contas hospitalares de convênio. Extração documental fiel e consolidada é mais importante que completar campos. Nunca invente dados de paciente, itens, quantidades ou preços. Reúna todos os arquivos em uma única conta, sem duplicar itens que aparecem em mais de uma foto.",
    input: [{ role: "user", content: [{ type: "input_text", text: `Esta é a parte ${p.indice + 1} de ${p.total} de uma única conta hospitalar fechada (arquivos ${p.primeiroArquivo} a ${p.primeiroArquivo + p.arquivos.length - 1} de ${p.totalArquivos}). Analise os arquivos desta parte em conjunto. As fotos podem representar páginas diferentes ou partes sobrepostas da mesma página: não duplique itens repetidos e não some cabeçalhos ou totais parciais como se fossem novas cobranças. Extraia fielmente os dados desta conta hospitalar brasileira. Transcreva os itens cobrados, quantidades, unidades, valores unitários e totais exatamente como estão nos documentos, sem calcular valores ausentes e sem usar conhecimento externo. Preencha totalCobrado somente se o total final da conta aparecer nesta parte; caso contrário use null. Cabeçalho (paciente, convênio, número) só se visível nesta parte. Use string vazia para campos textuais ausentes e null para números ou páginas não identificados. Nos alertas, aponte apenas inconsistências aritméticas ou campos ilegíveis observáveis; não invente divergências clínicas.` }, ...anexos(p)] }],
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
  })),
  lerParteDocumentos: (p) => chamarIA<LeituraDocumental>(leituraSchema, () => generateResponse({
    model: MODELO,
    instructions: "Você é auditor de contas hospitalares de convênio. Leia cada folha do prontuário e da conta com fidelidade; nunca invente itens, quantidades ou preços.",
    input: [{ role: "user", content: [{ type: "input_text", text:
        `Parte ${p.indice + 1} de ${p.total} dos documentos de UM paciente (arquivos ${p.primeiroArquivo} a ${p.primeiroArquivo + p.arquivos.length - 1} de ${p.totalArquivos}). ` +
        `Para cada arquivo, identifique o tipo de documento: Conta (conta hospitalar com valores), Gasto de sala, Descrição cirúrgica, Ficha anestésica, Farmácia (dispensação), Ficha de enfermagem, OPME (registro da ala de OPME), Etiqueta OPME, Prescrição, Checagem/aprazamento (horários checados com carimbo da técnica), Evolução, Nutrição, Fisioterapia, Exames, Outro. ` +
        `Depois liste em registros TUDO que cada documento registra como usado, administrado, dispensado, implantado, realizado ou cobrado: medicamentos, anestésicos, fios, materiais, OPME, dietas, gases, exames, procedimentos, taxas e diárias. Um registro por item por documento, com a quantidade total daquele documento. ` +
        `Em "item" use um nome padronizado igual em todos os documentos: princípio ativo para medicamentos (ex.: "FENTANIL"), nome genérico com medida para materiais (ex.: "TROCATER 10MM", "CLIP HEMOLOK"). ` +
        `Na Descrição cirúrgica, liste cada material, OPME, fio e anestésico citado no texto. Em Checagem/aprazamento conte só horários checados com carimbo. Em Prescrição calcule a quantidade pela dose e pelos horários (ex.: 12/12h por 5 dias = 10). ` +
        `valorUnitario só quando impresso (normalmente na Conta). Lote, série e registro ANVISA só se legíveis (etiquetas). Use string vazia e null quando ausente. ` +
        `Em falhasObservadas aponte rasuras, campos ilegíveis, falta de carimbo/assinatura ou itens citados sem quantidade. Não invente nada.` }, ...anexos(p)] }],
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
  })),
};

const etiquetaSchema = z.object({ lote: z.string(), serie: z.string(), registroAnvisa: z.string() });
export const lerEtiquetaIA = (imagem: string) => chamarIA(etiquetaSchema, () => generateResponse({
  model: MODELO,
  instructions: "Você lê etiquetas de OPME (órteses, próteses e materiais especiais) de hospitais brasileiros. Extraia exatamente como impresso o número de lote (LOT), número de série (SN/REF de série) e registro ANVISA (MS/Reg. ANVISA, 11 dígitos). Se um campo não estiver legível ou não existir, devolva string vazia. Nunca invente.",
  input: [{ role: "user", content: [
    { type: "input_text", text: "Extraia os dados desta etiqueta." },
    { type: "input_image", image_url: imagem, detail: "high" },
  ] }],
  text: { format: { type: "json_schema", name: "etiqueta", strict: true, schema: {
    type: "object", additionalProperties: false, required: ["lote", "serie", "registroAnvisa"],
    properties: { lote: str, serie: str, registroAnvisa: str },
  } } },
}));

const aprazamentoSchema = z.object({ itens: z.array(z.object({ nome: z.string(), checadasComCarimbo: z.number().int(), checadasSemCarimbo: z.number().int() })) });
export const lerAprazamentoIA = (pdf: string, medicacoes: string[]) => chamarIA(aprazamentoSchema, () => generateResponse({
  model: MODELO,
  instructions: "Você audita prontuários hospitalares brasileiros impressos e escaneados. Na prescrição/folha de aprazamento, cada horário aprazado de uma medicação é confirmado quando está checado (ticado, circulado ou rubricado) e tem o carimbo da técnica de enfermagem responsável. Para cada medicação pedida, conte os horários checados COM carimbo e os checados SEM carimbo, somando todos os dias do documento. Não conte horários não checados. Nunca invente; se a medicação não aparece, devolva 0.",
  input: [{ role: "user", content: [
    { type: "input_text", text: `Medicações a conferir: ${medicacoes.join("; ")}. Use exatamente esses nomes na resposta.` },
    { type: "input_file", filename: "prontuario.pdf", file_data: pdf },
  ] }],
  text: { format: { type: "json_schema", name: "aprazamento", strict: true, schema: {
    type: "object", additionalProperties: false, required: ["itens"],
    properties: { itens: { type: "array", items: {
      type: "object", additionalProperties: false, required: ["nome", "checadasComCarimbo", "checadasSemCarimbo"],
      properties: { nome: str, checadasComCarimbo: { type: "integer" }, checadasSemCarimbo: { type: "integer" } },
    } } },
  } } },
}));
