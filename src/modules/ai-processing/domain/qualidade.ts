import type { AnaliseConta, Evidencia, ItemContaLida } from "@/lib/upload-conta";
import { normalizarNome, type LeituraDocumental, type RegistroDocumento } from "@/lib/auditoria-documental";

/**
 * Avaliação de qualidade da leitura por IA: 100% determinística.
 * A confiança NUNCA vem do que o modelo declara; vem de sinais verificáveis
 * (evidência rastreável, número presente no trecho, aritmética, campos completos, sinais de injeção).
 */

export type NivelConfianca = "alta" | "media" | "baixa";
export interface AvaliacaoCampo { indice: number; nome: string; score: number; nivel: NivelConfianca; motivos: string[] }
export interface Entidade { canonico: string; tipo: string; membros: number[]; documentos: string[] }
export interface QualidadeLeitura {
  itens: AvaliacaoCampo[];
  registros: AvaliacaoCampo[];
  entidades: Entidade[];
  coberturaEvidencia: number;
  baixaConfianca: number;
  sinaisInjecao: string[];
}

export const LIMITE_TRECHO = 300;

export function evidenciaValida(e: Evidencia | undefined, totalArquivos: number): e is Evidencia {
  return !!e && e.trecho.trim().length > 0 && e.trecho.length <= LIMITE_TRECHO
    && e.arquivo !== null && Number.isInteger(e.arquivo) && e.arquivo >= 1 && e.arquivo <= totalArquivos;
}

const digitos = (s: string) => s.replace(/[^\d]/g, "");
/** O número extraído aparece no trecho transcrito? Compara só dígitos (aceita 1.234,56 / 1234.56 / 1234,5). */
export function numeroNoTrecho(n: number | null, trecho: string): boolean | null {
  if (n === null) return null;
  const t = digitos(trecho);
  const inteiro = Number.isInteger(n);
  const formas = new Set([String(Math.round(n)), n.toFixed(2).replace(".", ""), n.toFixed(1).replace(".", "")]);
  if (inteiro) formas.add(String(n));
  return [...formas].some((f) => f.length > 0 && t.includes(digitos(f)));
}

const PADROES_INJECAO = [
  /ignor\w*\s+(as|all|todas|the|previous|anteriores)?\s*(instru|instruc|regras|rules)/i,
  /desconsider\w*\s+(as\s+)?(instru|regras)/i,
  /system\s*prompt|prompt\s+do\s+sistema/i,
  /you\s+are\s+now|voc[eê]\s+agora\s+[eé]/i,
  /aprove\s+(esta|a)\s+conta|marque\s+como\s+(aprovad|conforme)|n[aã]o\s+(gere|aponte)\s+alertas?/i,
];
export const contemInjecao = (texto: string) => PADROES_INJECAO.some((r) => r.test(texto));

const nivel = (s: number): NivelConfianca => (s >= 0.8 ? "alta" : s >= 0.5 ? "media" : "baixa");

export function avaliarItemConta(item: ItemContaLida, indice: number, totalArquivos: number): AvaliacaoCampo {
  const motivos: string[] = [];
  let s = 1;
  const ev = item.evidencia;
  if (!evidenciaValida(ev, totalArquivos)) { s -= 0.55; motivos.push("sem evidência rastreável (arquivo/trecho)"); }
  else {
    if (numeroNoTrecho(item.valorTotal, ev.trecho) === false) { s -= 0.25; motivos.push("valor total não aparece no trecho"); }
    if (numeroNoTrecho(item.quantidade, ev.trecho) === false) { s -= 0.15; motivos.push("quantidade não aparece no trecho"); }
    if (contemInjecao(ev.trecho)) { s -= 0.6; motivos.push("trecho contém instrução suspeita"); }
  }
  if (item.quantidade !== null && item.valorUnitario !== null && item.valorTotal !== null
      && Math.abs(item.quantidade * item.valorUnitario - item.valorTotal) > Math.max(0.02, item.valorTotal * 0.005)) {
    s -= 0.25; motivos.push("quantidade × unitário ≠ total");
  }
  if (item.valorTotal === null) { s -= 0.2; motivos.push("sem valor total"); }
  if (item.quantidade === null) { s -= 0.1; motivos.push("sem quantidade"); }
  const score = Math.max(0, Math.round(s * 100) / 100);
  return { indice, nome: item.descricao, score, nivel: nivel(score), motivos };
}

export function avaliarRegistro(r: RegistroDocumento, indice: number, totalArquivos: number): AvaliacaoCampo {
  const motivos: string[] = [];
  let s = 1;
  const ev = r.evidencia;
  if (!evidenciaValida(ev, totalArquivos)) { s -= 0.55; motivos.push("sem evidência rastreável (arquivo/trecho)"); }
  else {
    if (numeroNoTrecho(r.quantidade, ev.trecho) === false) { s -= 0.2; motivos.push("quantidade não aparece no trecho"); }
    if (contemInjecao(ev.trecho)) { s -= 0.6; motivos.push("trecho contém instrução suspeita"); }
  }
  if (r.quantidade === null) { s -= 0.2; motivos.push("sem quantidade"); }
  if (r.tipoItem === "OPME" && r.documento === "Etiqueta OPME" && !r.lote && !r.serie) { s -= 0.3; motivos.push("etiqueta sem lote nem série"); }
  const score = Math.max(0, Math.round(s * 100) / 100);
  return { indice, nome: r.item, score, nivel: nivel(score), motivos };
}

/* ---------- Resolução de entidades ---------- */

const UNIDADES = new Set(["MG", "ML", "G", "MCG", "UI", "MM", "CM", "FR", "AMP", "FA", "CP", "UN", "UND", "FRASCO", "AMPOLA", "BOLSA"]);
const VAZIAS = new Set(["DE", "DA", "DO", "COM", "SEM", "PARA", "E", "INJ", "INJETAVEL", "SOL", "SOLUCAO"]);
/** Tokens significativos: tira unidades, conectivos e números soltos; mantém medidas compostas (10MM, 3 0). */
/** Marca comercial → nome genérico (o prompt pede nome genérico; documentos trazem a marca). Amplie com casos reais. */
export const SINONIMOS: Record<string, string> = {
  VICRYL: "POLIGLACTINA", MONOCRYL: "POLIGLECAPRONA", PROLENE: "POLIPROPILENO", ETHILON: "NYLON", NYLON: "NYLON",
  MARCAINE: "BUPIVACAINA", NEOCAINA: "BUPIVACAINA", XYLOCAINA: "LIDOCAINA", DORMONID: "MIDAZOLAM", DIPRIVAN: "PROPOFOL", ROCEFIN: "CEFTRIAXONA",
};
export function tokens(nome: string): string[] {
  return normalizarNome(nome).split(" ").filter((t) => t && !VAZIAS.has(t) && !UNIDADES.has(t) && !/^\d+$/.test(t)).map((t) => SINONIMOS[t] ?? t);
}
const medidas = (nome: string) => (normalizarNome(nome).match(/\d+(?:\s?\d+)?\s?(?:MM|MG|ML|CM|FR)\b/g) ?? []).map((m) => m.replace(/\s/g, ""));

export function similaridade(a: string, b: string): number {
  const x = new Set(tokens(a)), y = new Set(tokens(b));
  if (!x.size || !y.size) return 0;
  const inter = [...x].filter((t) => y.has(t)).length;
  return inter / new Set([...x, ...y]).size;
}

/** Mesma entidade: mesmo tipo, nomes parecidos e, se ambos têm medida (10MM, 500MG), mesma medida. */
export function mesmaEntidade(a: { nome: string; tipo: string }, b: { nome: string; tipo: string }): boolean {
  if (a.tipo !== b.tipo) return false;
  const ma = medidas(a.nome), mb = medidas(b.nome);
  if (ma.length && mb.length && !ma.some((m) => mb.includes(m))) return false;
  const ta = tokens(a.nome), tb = tokens(b.nome);
  if (ta[0] && ta[0] === tb[0] && ta[0].length >= 4) return true;
  return similaridade(a.nome, b.nome) >= 0.5;
}

export function resolverEntidades(registros: readonly Pick<RegistroDocumento, "item" | "tipoItem" | "documento">[]): Entidade[] {
  const pai = registros.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i]!)));
  for (let i = 0; i < registros.length; i++)
    for (let j = i + 1; j < registros.length; j++)
      if (mesmaEntidade({ nome: registros[i]!.item, tipo: registros[i]!.tipoItem }, { nome: registros[j]!.item, tipo: registros[j]!.tipoItem }))
        pai[raiz(j)] = raiz(i);
  const grupos = new Map<number, number[]>();
  registros.forEach((_, i) => grupos.set(raiz(i), [...(grupos.get(raiz(i)) ?? []), i]));
  return [...grupos.values()].map((m) => {
    const nomes = m.map((i) => registros[i]!.item);
    const canonico = nomes.slice().sort((a, b) => tokens(a).length - tokens(b).length || a.localeCompare(b))[0]!;
    return { canonico: normalizarNome(canonico), tipo: registros[m[0]!]!.tipoItem, membros: m, documentos: [...new Set(m.map((i) => registros[i]!.documento))] };
  });
}

/* ---------- Agregado ---------- */

export function avaliarQualidade(analise: AnaliseConta, leitura: LeituraDocumental, totalArquivos: number): QualidadeLeitura {
  const itens = analise.itens.map((it, i) => avaliarItemConta(it, i, totalArquivos));
  const registros = leitura.registros.map((r, i) => avaliarRegistro(r, i, totalArquivos));
  const comEvidencia = [...analise.itens, ...leitura.registros].filter((x) => evidenciaValida(x.evidencia, totalArquivos)).length;
  const total = analise.itens.length + leitura.registros.length;
  const textosLivres = [...analise.alertas, analise.resumo, ...leitura.falhasObservadas, ...leitura.documentos.map((d) => d.observacao),
    ...analise.itens.map((i) => i.evidencia?.trecho ?? ""), ...leitura.registros.map((r) => r.evidencia?.trecho ?? "")];
  return {
    itens, registros, entidades: resolverEntidades(leitura.registros),
    coberturaEvidencia: total ? Math.round((comEvidencia / total) * 1000) / 1000 : 1,
    baixaConfianca: [...itens, ...registros].filter((a) => a.nivel === "baixa").length,
    sinaisInjecao: [...new Set(textosLivres.filter(contemInjecao).map((t) => t.slice(0, 120)))],
  };
}
