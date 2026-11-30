import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AnaliseConta, ItemContaLida } from "@/lib/upload-conta";

/** A conta real que serve de base: a última conta concluída com mais arquivos (a conta fechada completa). */
export interface ContaBase { id: string; arquivos: number; enviadaEm: string; analise: AnaliseConta }

export const contaBaseQuery = queryOptions({
  queryKey: ["conta-base"],
  queryFn: async (): Promise<ContaBase | null> => {
    const { data, error } = await supabase
      .from("contas_enviadas")
      .select("id, created_at, analise, arquivos_conta(id)")
      .eq("status", "concluida")
      .order("created_at", { ascending: false });
    if (error) throw error;
    const melhor = [...data].filter((c) => c.analise)
      .sort((a, b) => b.arquivos_conta.length - a.arquivos_conta.length)[0];
    if (!melhor) return null;
    return { id: melhor.id, arquivos: melhor.arquivos_conta.length, enviadaEm: melhor.created_at, analise: melhor.analise as unknown as AnaliseConta };
  },
});

/** "MEDICAMENTOS — 17/11/2026" → grupo "MEDICAMENTOS", data "17/11/2026". */
export function separarCategoria(categoria: string): { grupo: string; data: string | null } {
  const m = categoria.match(/^(.*?)\s*[—-]\s*(\d{2}\/\d{2}\/\d{4})\s*$/);
  return m ? { grupo: m[1]!.trim().toUpperCase(), data: m[2]! } : { grupo: categoria.trim().toUpperCase() || "SEM GRUPO", data: null };
}

const centavos = (v: number) => Math.round(v * 100);

/** Diferença entre o total impresso e quantidade × unitário (null quando falta dado ou bate ao centavo). */
export function diferencaCalculo(i: ItemContaLida): number | null {
  if (i.quantidade === null || i.valorUnitario === null || i.valorTotal === null) return null;
  const d = centavos(i.valorTotal) - centavos(i.quantidade * i.valorUnitario);
  return Math.abs(d) <= 1 ? null : d / 100;
}

export interface ResumoConta {
  totalConta: number | null;
  somaItens: number;
  naoIdentificado: number | null;
  porGrupo: { grupo: string; itens: number; valor: number }[];
  divergencias: { item: ItemContaLida; diferenca: number }[];
}

export function resumirConta(a: AnaliseConta): ResumoConta {
  const grupos = new Map<string, { itens: number; valor: number }>();
  let somaItens = 0;
  for (const i of a.itens) {
    const v = i.valorTotal ?? 0;
    somaItens += v;
    const g = separarCategoria(i.categoria).grupo;
    const atual = grupos.get(g) ?? { itens: 0, valor: 0 };
    grupos.set(g, { itens: atual.itens + 1, valor: atual.valor + v });
  }
  somaItens = centavos(somaItens) / 100;
  const divergencias = a.itens.flatMap((item) => {
    const diferenca = diferencaCalculo(item);
    return diferenca === null ? [] : [{ item, diferenca }];
  });
  return {
    totalConta: a.totalCobrado,
    somaItens,
    naoIdentificado: a.totalCobrado === null ? null : centavos(a.totalCobrado - somaItens) / 100,
    porGrupo: [...grupos].map(([grupo, g]) => ({ grupo, ...g, valor: centavos(g.valor) / 100 })).sort((x, y) => y.valor - x.valor),
    divergencias,
  };
}

export const ehMedicamento = (i: ItemContaLida) => separarCategoria(i.categoria).grupo.startsWith("MEDICAMENTO");
