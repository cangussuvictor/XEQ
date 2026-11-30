import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AnaliseConta, ItemContaLida } from "@/lib/upload-conta";

/** A conta real que serve de base: a última conta concluída com mais arquivos (a conta fechada completa). */
export interface ContaBase { id: string; arquivos: number; enviadaEm: string; analise: AnaliseConta }

export interface ContaResumo { id: string; arquivos: number; enviadaEm: string; rotulo: string; total: number | null }

/** Lista leve das contas concluídas (sem o JSON da análise), mais arquivos primeiro. */
export const contasListaQuery = queryOptions({
  queryKey: ["conta-base", "lista"],
  queryFn: async (): Promise<ContaResumo[]> => {
    const { data, error } = await supabase
      .from("contas_enviadas")
      .select("id, created_at, procedimento, convenio, total_cobrado, nome_arquivo, arquivos_conta(id)")
      .eq("status", "concluida")
      .not("analise", "is", null)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data
      .map((c) => ({
        id: c.id, arquivos: c.arquivos_conta.length, enviadaEm: c.created_at,
        rotulo: [c.procedimento, c.convenio].filter(Boolean).join(" · ") || c.nome_arquivo,
        total: c.total_cobrado === null ? null : Number(c.total_cobrado),
      }))
      .sort((x, y) => y.arquivos - x.arquivos);
  },
});

export const contaQuery = (id: string) => queryOptions({
  queryKey: ["conta-base", "conta", id],
  queryFn: async (): Promise<ContaBase> => {
    const { data, error } = await supabase
      .from("contas_enviadas").select("id, created_at, analise, arquivos_conta(id)").eq("id", id).single();
    if (error) throw error;
    return { id: data.id, arquivos: data.arquivos_conta.length, enviadaEm: data.created_at, analise: data.analise as unknown as AnaliseConta };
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
