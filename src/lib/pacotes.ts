import { separarCategoria } from "@/lib/conta-real";
import type { AnaliseConta } from "@/lib/upload-conta";

export interface ItemPacote { descricao: string; grupo: string; qtdMedia: number; custoMedio: number }
export interface PacoteCirurgia { procedimento: string; contas: number; custoTotal: number; grupos: { grupo: string; custo: number }[]; itens: ItemPacote[] }

const chave = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");

/** Custo médio por cirurgia (só custos, sem margem): média por conta de cada item, agrupada pelo procedimento. */
export function montarPacotes(contas: AnaliseConta[]): PacoteCirurgia[] {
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
      const k = chave(i.descricao);
      const atual = itens.get(k) ?? { descricao: i.descricao.trim(), grupo: separarCategoria(i.categoria).grupo, qtdMedia: 0, custoMedio: 0 };
      atual.qtdMedia += (i.quantidade ?? 0) / n;
      atual.custoMedio += (i.valorTotal ?? 0) / n;
      itens.set(k, atual);
    }
    const lista2 = [...itens.values()].sort((x, y) => y.custoMedio - x.custoMedio);
    const grupos = new Map<string, number>();
    for (const i of lista2) grupos.set(i.grupo, (grupos.get(i.grupo) ?? 0) + i.custoMedio);
    return {
      procedimento, contas: n, itens: lista2,
      custoTotal: lista2.reduce((s, i) => s + i.custoMedio, 0),
      grupos: [...grupos.entries()].map(([grupo, custo]) => ({ grupo, custo })).sort((x, y) => y.custo - x.custo),
    };
  }).sort((x, y) => y.contas - x.contas || y.custoTotal - x.custoTotal);
}
