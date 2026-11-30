import type { Evidencia } from "@/lib/upload-conta";
import { mesmaEntidade, resolverEntidades } from "../domain/qualidade";

/** Métricas de avaliação OFFLINE (dataset rotulado). O monitoramento em produção fica em ia_chamadas / ia_monitoramento_diario. */

export interface ItemRotulado { nome: string; tipo?: string; quantidade: number | null; valorUnitario?: number | null; valorTotal?: number | null }
export interface ItemPrevisto extends ItemRotulado { evidencia?: Evidencia }

export interface Contagem { vp: number; fp: number; fn: number; vn: number }
export const somar = (cs: Contagem[]): Contagem => cs.reduce((a, c) => ({ vp: a.vp + c.vp, fp: a.fp + c.fp, fn: a.fn + c.fn, vn: a.vn + c.vn }), { vp: 0, fp: 0, fn: 0, vn: 0 });

const div = (a: number, b: number) => (b === 0 ? 1 : a / b);
const r3 = (x: number) => Math.round(x * 1000) / 1000;
export function taxas(c: Contagem) {
  const precision = div(c.vp, c.vp + c.fp), recall = div(c.vp, c.vp + c.fn);
  return {
    precision: r3(precision), recall: r3(recall), f1: r3(precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)),
    falsePositiveRate: r3(c.fp + c.vn === 0 ? 0 : c.fp / (c.fp + c.vn)),
    falseNegativeRate: r3(c.vp + c.fn === 0 ? 0 : c.fn / (c.vp + c.fn)),
  };
}

const mesmo = (a: ItemRotulado, b: ItemRotulado) => mesmaEntidade({ nome: a.nome, tipo: a.tipo ?? "" }, { nome: b.nome, tipo: b.tipo ?? "" });
const igualNum = (a: number | null | undefined, b: number | null | undefined) =>
  (a ?? null) === (b ?? null) || (a != null && b != null && Math.abs(a - b) <= 0.01);

/** Emparelha previsto × esperado (1:1, guloso por entidade). */
export function emparelhar(esperado: readonly ItemRotulado[], previsto: readonly ItemPrevisto[]) {
  const usados = new Set<number>();
  const pares: { e: ItemRotulado; p: ItemPrevisto }[] = [];
  const faltando: ItemRotulado[] = [];
  for (const e of esperado) {
    const j = previsto.findIndex((p, i) => !usados.has(i) && mesmo(e, p));
    if (j < 0) { faltando.push(e); continue; }
    usados.add(j); pares.push({ e, p: previsto[j]! });
  }
  return { pares, faltando, sobrando: previsto.filter((_, i) => !usados.has(i)) };
}

/** Extração: VP = item esperado encontrado; FP = item inventado; FN = item perdido. */
export function avaliarExtracao(esperado: readonly ItemRotulado[], previsto: readonly ItemPrevisto[], totalArquivos: number) {
  const { pares, faltando, sobrando } = emparelhar(esperado, previsto);
  const campos = ["quantidade", "valorUnitario", "valorTotal"] as const;
  let certos = 0, totalCampos = 0;
  for (const { e, p } of pares) for (const c of campos) {
    if (e[c] === undefined) continue;
    totalCampos++; if (igualNum(e[c], p[c])) certos++;
  }
  const comEvidencia = previsto.filter((p) => p.evidencia && p.evidencia.trecho.trim() && p.evidencia.arquivo !== null && p.evidencia.arquivo >= 1 && p.evidencia.arquivo <= totalArquivos).length;
  return {
    contagem: { vp: pares.length, fp: sobrando.length, fn: faltando.length, vn: 0 } as Contagem,
    camposCertos: certos, camposTotal: totalCampos,
    evidenciaCom: comEvidencia, evidenciaTotal: previsto.length,
    inventados: sobrando.map((s) => s.nome), perdidos: faltando.map((f) => f.nome),
  };
}

/** Achados (sinalizar ou não cada item candidato): permite FPR real, pois há negativos. */
export function avaliarAchados(candidatos: readonly string[], esperados: readonly string[], sinalizados: readonly string[]): Contagem {
  const e = new Set(esperados), s = new Set(sinalizados);
  const c: Contagem = { vp: 0, fp: 0, fn: 0, vn: 0 };
  for (const x of candidatos) {
    if (e.has(x) && s.has(x)) c.vp++; else if (!e.has(x) && s.has(x)) c.fp++; else if (e.has(x)) c.fn++; else c.vn++;
  }
  return c;
}

/** Acurácia de entity matching: concordância par a par (mesmo grupo / grupos diferentes) com o rótulo. */
export function avaliarEntidades(registros: readonly { item: string; tipoItem: string; documento: string }[], grupoEsperado: readonly string[]) {
  const ents = resolverEntidades(registros as never);
  const grupo = new Map<number, number>();
  ents.forEach((e, g) => e.membros.forEach((m) => grupo.set(m, g)));
  let certos = 0, total = 0;
  for (let i = 0; i < registros.length; i++) for (let j = i + 1; j < registros.length; j++) {
    total++;
    if ((grupo.get(i) === grupo.get(j)) === (grupoEsperado[i] === grupoEsperado[j])) certos++;
  }
  return { certos, total };
}

export interface Execucao { documentos: number; latenciaMs: number; custoCreditos: number | null }
export function custoLatencia(execs: readonly Execucao[], contas: number) {
  const lat = execs.map((e) => e.latenciaMs).sort((a, b) => a - b);
  const docs = execs.reduce((s, e) => s + e.documentos, 0);
  const custos = execs.map((e) => e.custoCreditos).filter((c): c is number => c !== null);
  const custo = custos.reduce((s, c) => s + c, 0);
  return {
    latenciaMediaMs: lat.length ? Math.round(lat.reduce((s, x) => s + x, 0) / lat.length) : 0,
    latenciaP95Ms: lat.length ? lat[Math.min(lat.length - 1, Math.ceil(lat.length * 0.95) - 1)]! : 0,
    custoPorDocumento: custos.length && docs ? Math.round((custo / docs) * 1e6) / 1e6 : null,
    custoPorConta: custos.length && contas ? Math.round((custo / contas) * 1e6) / 1e6 : null,
  };
}

export const razao = (a: number, b: number) => r3(div(a, b));
