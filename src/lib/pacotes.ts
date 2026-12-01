import { separarCategoria } from "@/lib/conta-real";
import type { AnaliseConta, ItemContaLida } from "@/lib/upload-conta";

export interface ItemPacote { descricao: string; grupo: string; unidade: string; qtdMedia: number; custoMedio: number | null; valorUnitarioMedio: number | null; referencias: number; semPreco: number }
export interface PacoteCirurgia { procedimento: string; contas: number; custoTotal: number | null; semPreco: number; grupos: { grupo: string; custo: number | null }[]; itens: ItemPacote[] }

const chave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replace(/\s+/g, " ");
// Match the full description and unit: never multiply an ampoule price by mg/ml.
const chaveItem = (i: ItemContaLida) => `${chave(i.descricao)}|${chave(i.unidade)}`;
const positivo = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;
const moeda = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Custo médio por cirurgia (só custos, sem margem): média por conta de cada item, agrupada pelo procedimento. */
export function montarPacotes(contas: AnaliseConta[]): PacoteCirurgia[] {
  const precos = new Map<string, number[]>();
  for (const conta of contas) for (const item of conta.itens) {
    const valor = positivo(item.valorUnitario) ? item.valorUnitario
      : positivo(item.valorTotal) && positivo(item.quantidade) ? item.valorTotal / item.quantidade : null;
    if (valor === null) continue;
    const k = chaveItem(item);
    precos.set(k, [...(precos.get(k) ?? []), valor]);
  }
  const porProc = new Map<string, AnaliseConta[]>();
  for (const a of contas) {
    if (!a.procedimento?.trim() || a.itens.length === 0) continue;
    const k = chave(a.procedimento);
    porProc.set(k, [...(porProc.get(k) ?? []), a]);
  }
  return [...porProc.entries()].map(([procedimento, lista]) => {
    const n = lista.length;
    const itens = new Map<string, ItemPacote>();
    for (const a of lista) for (const i of a.itens) {
      const k = chaveItem(i);
      const referencias = precos.get(k) ?? [];
      const valorUnitarioMedio = referencias.length ? referencias.reduce((s, v) => s + v, 0) / referencias.length : null;
      const atual = itens.get(k) ?? { descricao: i.descricao.trim(), grupo: separarCategoria(i.categoria).grupo, unidade: i.unidade, qtdMedia: 0, custoMedio: null, valorUnitarioMedio, referencias: referencias.length, semPreco: 0 };
      atual.qtdMedia += (i.quantidade ?? 0) / n;
      const custo = positivo(i.valorTotal) ? i.valorTotal
        : positivo(i.quantidade) && valorUnitarioMedio !== null ? i.quantidade * valorUnitarioMedio : null;
      if (custo === null) atual.semPreco += 1;
      else atual.custoMedio = (atual.custoMedio ?? 0) + custo / n;
      itens.set(k, atual);
    }
    const lista2 = [...itens.values()].sort((x, y) => (y.custoMedio ?? 0) - (x.custoMedio ?? 0));
    const grupos = new Map<string, number | null>();
    for (const i of lista2) grupos.set(i.grupo, i.custoMedio === null ? grupos.get(i.grupo) ?? null : (grupos.get(i.grupo) ?? 0) + i.custoMedio);
    return {
      procedimento, contas: n, itens: lista2,
      semPreco: lista2.filter((i) => i.semPreco > 0).length,
      custoTotal: lista2.some((i) => i.custoMedio !== null) ? moeda(lista2.reduce((s, i) => s + (i.custoMedio ?? 0), 0)) : null,
      grupos: [...grupos.entries()].map(([grupo, custo]) => ({ grupo, custo })).sort((x, y) => (y.custo ?? 0) - (x.custo ?? 0)),
    };
  }).sort((x, y) => y.contas - x.contas || (y.custoTotal ?? 0) - (x.custoTotal ?? 0));
}
