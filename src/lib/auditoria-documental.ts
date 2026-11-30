import { regras as regrasCirurgicas, type Tipo } from "@/lib/cruzamento";

export const tiposDocumento = [
  "Conta", "Gasto de sala", "Descrição cirúrgica", "Ficha anestésica", "Farmácia", "Ficha de enfermagem", "OPME", "Etiqueta OPME",
  "Prescrição", "Checagem/aprazamento", "Evolução", "Nutrição", "Fisioterapia", "Exames", "Outro",
] as const;
export type TipoDocumento = (typeof tiposDocumento)[number];

export const tiposItem = ["OPME", "Anestésico local", "Medicação anestésica", "Fio cirúrgico", "Material de enfermagem", "Medicamento", "Dieta", "Exame", "Material", "Procedimento", "Outro"] as const;
export type TipoItem = (typeof tiposItem)[number];

export interface RegistroDocumento {
  documento: TipoDocumento;
  item: string;
  tipoItem: TipoItem;
  quantidade: number | null;
  unidade: string;
  valorUnitario: number | null;
  lote: string;
  serie: string;
  registroAnvisa: string;
  evidencia?: import("./upload-conta").Evidencia | undefined;
}

export interface LeituraDocumental {
  paciente: string;
  convenio: string;
  procedimento: string;
  documentos: { arquivo: number; tipo: TipoDocumento; observacao: string }[];
  registros: RegistroDocumento[];
  falhasObservadas: string[];
}

/** Versão das regras de auditoria: gravada em cada conferência para reprodutibilidade. Mude ao alterar regras. */
export const VERSAO_REGRAS = "2026-11-30.3";

/**
 * Folhas que valem por outra no cruzamento: a ficha de sala (gasto de sala) é o registro da farmácia no bloco;
 * a evolução diária da enfermagem registra os materiais de enfermagem (jelco, agulha, seringa, equipo) na enfermaria.
 */
export const documentosEquivalentes: Partial<Record<TipoDocumento, TipoDocumento[]>> = {
  "Farmácia": ["Gasto de sala"],
  "Ficha de enfermagem": ["Evolução"],
};

/** Preço unitário de referência por item (nome normalizado), vindo das contas já salvas (Brasíndice impresso). */
export type TabelaPrecos = Readonly<Record<string, number>>;

export function precoDaTabela(tabela: TabelaPrecos, item: string): number | null {
  const n = normalizarNome(item);
  if (tabela[n] !== undefined) return tabela[n]!;
  const chave = Object.keys(tabela).find((k) => mesmoItem(k, item));
  return chave === undefined ? null : tabela[chave]!;
}

/** Documentos que precisam registrar cada tipo de item (regras do hospital). */
export const documentosObrigatorios: Record<TipoItem, TipoDocumento[]> = {
  ...(Object.fromEntries(Object.entries(regrasCirurgicas)) as Record<Tipo, TipoDocumento[]>),
  "OPME": ["OPME", "Descrição cirúrgica", "Etiqueta OPME"],
  "Medicamento": ["Prescrição", "Farmácia", "Checagem/aprazamento"],
  "Dieta": ["Prescrição", "Nutrição"],
  "Exame": ["Prescrição", "Exames"],
  "Material": [],
  "Procedimento": [],
  "Outro": [],
};

/** Documentos clínicos: provam o uso. Conta é o que foi cobrado. */
const naoClinicos: TipoDocumento[] = ["Conta", "Outro"];

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const normalizarNome = (s: string) => semAcento(s).toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const tokenPrincipal = (s: string) => normalizarNome(s).split(" ").find((t) => t.length >= 4 && !/^\d/.test(t)) ?? normalizarNome(s);

/** Mesmo item em documentos diferentes: nome igual, um contém o outro, ou mesma palavra principal. */
export function mesmoItem(a: string, b: string) {
  const x = normalizarNome(a), y = normalizarNome(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x) || tokenPrincipal(a) === tokenPrincipal(b);
}

export type Situacao = "Cobrado" | "Cobrado a menos" | "Cobrado a mais" | "Não cobrado" | "Conta não enviada";

export interface ItemAuditado {
  item: string;
  tipoItem: TipoItem;
  qtd: Partial<Record<TipoDocumento, number>>;
  /** Quantidade que os documentos clínicos sustentam e deve estar na conta. */
  aCobrar: number;
  cobrado: number | null;
  valorUnitario: number | null;
  situacao: Situacao;
  /** Valor a lançar (positivo) ou com risco de glosa (negativo). */
  impacto: number | null;
  /** De onde veio o preço: a própria conta ou contas já salvas no banco. */
  origemPreco?: "conta" | "banco";
  etiqueta?: { lote: string; serie: string; registroAnvisa: string };
}

export interface Falha { regra: string; gravidade: "alta" | "media"; item: string; mensagem: string }

export interface ResultadoAuditoria {
  documentosEnviados: TipoDocumento[];
  documentosAusentes: TipoDocumento[];
  itens: ItemAuditado[];
  falhas: Falha[];
  totalALancar: number;
}

export function auditarDocumentos(l: LeituraDocumental, precos: TabelaPrecos = {}): ResultadoAuditoria {
  const enviados = [...new Set([...l.documentos.map((d) => d.tipo), ...l.registros.map((r) => r.documento)])];
  const temConta = enviados.includes("Conta");
  const grupos: { nome: string; regs: RegistroDocumento[] }[] = [];
  for (const r of l.registros) {
    if (!r.item.trim()) continue;
    const g = grupos.find((x) => mesmoItem(x.nome, r.item));
    if (g) { g.regs.push(r); if (r.documento !== "Conta" && g.regs.every((x) => x.documento === "Conta" || x === r)) g.nome = r.item; }
    else grupos.push({ nome: r.item, regs: [r] });
  }
  const falhas: Falha[] = [];
  const ausentes = new Set<TipoDocumento>();
  const itens = grupos.map(({ nome, regs }): ItemAuditado => {
    const tipoItem = (regs.find((r) => r.documento !== "Conta") ?? regs[0]!).tipoItem;
    const qtd: Partial<Record<TipoDocumento, number>> = {};
    // A mesma folha lida em fotos sobrepostas: vale a maior quantidade, não a soma.
    for (const r of regs) qtd[r.documento] = Math.max(qtd[r.documento] ?? 0, r.quantidade ?? (r.documento === "Etiqueta OPME" ? 1 : 0));
    const clinicos = (Object.keys(qtd) as TipoDocumento[]).filter((d) => !naoClinicos.includes(d) && d !== "Etiqueta OPME");
    const referencia = Math.max(0, ...clinicos.map((d) => qtd[d] ?? 0));
    const refDoc = clinicos.find((d) => qtd[d] === referencia);
    // Medicação na enfermaria: só o que foi checado com carimbo é cobrável.
    const aCobrar = tipoItem === "Medicamento" && enviados.includes("Checagem/aprazamento") ? (qtd["Checagem/aprazamento"] ?? 0) : referencia;
    const etq = regs.find((r) => r.documento === "Etiqueta OPME" || (r.lote || r.serie || r.registroAnvisa));
    const precoLido = regs.find((r) => r.documento === "Conta" && r.valorUnitario !== null)?.valorUnitario ?? regs.find((r) => r.valorUnitario !== null)?.valorUnitario ?? null;
    const precoBanco = precoLido === null ? precoDaTabela(precos, nome) : null;
    const valorUnitario = precoLido ?? precoBanco;
    const cobrado = temConta ? (qtd.Conta ?? 0) : null;

    for (const d of documentosObrigatorios[tipoItem]) {
      if (d === "Etiqueta OPME") continue;
      const aceitos = [d, ...(documentosEquivalentes[d] ?? [])];
      if (!aceitos.some((x) => enviados.includes(x))) { ausentes.add(d); continue; }
      const q = Math.max(0, ...aceitos.map((x) => qtd[x] ?? 0));
      const base = Math.max(referencia, qtd.Conta ?? 0);
      if (q < base) falhas.push({ regra: `documento-obrigatorio:${tipoItem}:${d}`,
        gravidade: tipoItem === "OPME" || q === 0 ? "alta" : "media", item: nome,
        mensagem: q === 0 ? `${refDoc ?? "Conta"} registra ${base}, mas ${d} não registra o item` : `${refDoc ?? "Conta"} registra ${base}, mas ${d} registra só ${q}`,
      });
    }
    if (tipoItem === "OPME" && !(etq && (etq.lote || etq.serie || etq.registroAnvisa)))
      falhas.push({ regra: "opme.etiqueta-ausente", gravidade: "alta", item: nome, mensagem: "OPME sem etiqueta com lote, série e registro ANVISA" });

    let situacao: Situacao = "Conta não enviada";
    let impacto: number | null = null;
    if (cobrado !== null) {
      situacao = cobrado === aCobrar ? "Cobrado" : cobrado === 0 ? "Não cobrado" : cobrado < aCobrar ? "Cobrado a menos" : "Cobrado a mais";
      impacto = valorUnitario === null ? null : (aCobrar - cobrado) * valorUnitario;
      if (situacao === "Não cobrado" || situacao === "Cobrado a menos")
        falhas.push({ regra: "cobranca.a-menor", gravidade: "alta", item: nome, mensagem: `Documentos sustentam ${aCobrar}, conta cobra ${cobrado}: lançar ${aCobrar - cobrado}` });
      if (situacao === "Cobrado a mais")
        falhas.push({ regra: "cobranca.a-maior", gravidade: "alta", item: nome, mensagem: `Conta cobra ${cobrado}, documentos sustentam só ${aCobrar}: risco de glosa` });
    }
    if (precoBanco !== null && aCobrar > 0 && (cobrado ?? 0) < aCobrar)
      falhas.push({ regra: "preco.referencia-banco", gravidade: "media", item: nome, mensagem: `Sem preço na conta: precificado pelo banco de contas (Brasíndice impresso) a ${precoBanco.toFixed(2)} por unidade` });
    return { item: nome, tipoItem, qtd, aCobrar, cobrado, valorUnitario, situacao, impacto,
      ...(valorUnitario !== null ? { origemPreco: precoLido !== null ? "conta" as const : "banco" as const } : {}),
      ...(etq && (etq.lote || etq.serie || etq.registroAnvisa) ? { etiqueta: { lote: etq.lote, serie: etq.serie, registroAnvisa: etq.registroAnvisa } } : {}) };
  });
  for (const f of l.falhasObservadas) falhas.push({ regra: "ia.falha-observada", gravidade: "media", item: "Leitura", mensagem: f });
  falhas.sort((a, b) => (a.gravidade === b.gravidade ? 0 : a.gravidade === "alta" ? -1 : 1));
  return {
    documentosEnviados: enviados, documentosAusentes: [...ausentes], itens, falhas,
    totalALancar: itens.reduce((s, i) => s + Math.max(0, i.impacto ?? 0), 0),
  };
}

/** Junta as leituras de cada lote de fotos. */
export function juntarLeituras(partes: readonly LeituraDocumental[]): LeituraDocumental {
  const primeiro = (c: "paciente" | "convenio" | "procedimento") => partes.map((p) => p[c].trim()).find(Boolean) ?? "";
  return {
    paciente: primeiro("paciente"), convenio: primeiro("convenio"), procedimento: primeiro("procedimento"),
    documentos: partes.flatMap((p) => p.documentos), registros: partes.flatMap((p) => p.registros),
    falhasObservadas: [...new Set(partes.flatMap((p) => p.falhasObservadas))],
  };
}
