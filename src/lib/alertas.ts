import type { AnaliseConta, ItemContaLida } from "@/lib/upload-conta";
import { resumirConta, separarCategoria } from "@/lib/conta-real";

export type Gravidade = "alta" | "media";
/** regra: identificador estável da regra que gerou o alerta (proveniência; muda só com VERSAO_REGRAS). */
export interface Alerta { regra: string; gravidade: Gravidade; titulo: string; detalhe: string; valor: number | null }

const chave = (i: ItemContaLida) => {
  const { data } = separarCategoria(i.categoria);
  return `${i.descricao.trim().toLowerCase().replace(/\s+/g, " ")}|${data ?? ""}`;
};

/** Red flags da conta: tudo que não bate é apontado, do mais grave ao menos grave. */
export function gerarAlertas(a: AnaliseConta): Alerta[] {
  const r = resumirConta(a);
  const out: Alerta[] = [];
  if (r.naoIdentificado !== null && Math.abs(r.naoIdentificado) > 0.01)
    out.push({ regra: "conta.total-diverge-itens", gravidade: "alta", titulo: "Total da conta não bate com os itens", detalhe: `Itens somam ${r.somaItens.toFixed(2)}, total impresso ${r.totalConta?.toFixed(2)}.`, valor: r.naoIdentificado });
  if (r.totalConta === null)
    out.push({ regra: "conta.total-ausente", gravidade: "media", titulo: "Total final da conta não encontrado", detalhe: "Nenhuma página mostra o total fechado.", valor: null });
  for (const { item, diferenca } of r.divergencias)
    out.push({ regra: "conta.calculo-linha", gravidade: "alta", titulo: `Cálculo divergente: ${item.descricao}`, detalhe: `${item.quantidade} × ${item.valorUnitario} ≠ total impresso ${item.valorTotal}.`, valor: diferenca });
  const vistos = new Map<string, number>();
  for (const i of a.itens) vistos.set(chave(i), (vistos.get(chave(i)) ?? 0) + 1);
  for (const [k, n] of vistos) if (n > 1) {
    const [desc, data] = k.split("|");
    out.push({ regra: "conta.duplicidade", gravidade: "media", titulo: `Possível cobrança em duplicidade: ${desc}`, detalhe: `Lançado ${n} vezes${data ? ` em ${data}` : ""}.`, valor: null });
  }
  for (const i of a.itens) {
    if (i.quantidade === null || i.valorTotal === null)
      out.push({ regra: "conta.campo-ausente", gravidade: "media", titulo: `Item sem quantidade ou valor: ${i.descricao}`, detalhe: "Campo ilegível ou ausente na conta.", valor: null });
    else if (i.quantidade <= 0 || i.valorTotal < 0)
      out.push({ regra: "conta.valor-invalido", gravidade: "alta", titulo: `Quantidade ou valor inválido: ${i.descricao}`, detalhe: `Qtd. ${i.quantidade}, total ${i.valorTotal}.`, valor: i.valorTotal });
  }
  for (const t of a.alertas) out.push({ regra: "ia.alerta-leitura", gravidade: "media", titulo: "Observado na leitura", detalhe: t, valor: null });
  return out.sort((x, y) => (x.gravidade === y.gravidade ? 0 : x.gravidade === "alta" ? -1 : 1));
}
