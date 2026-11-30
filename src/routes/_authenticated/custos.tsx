import { createFileRoute } from "@tanstack/react-router";
import { Shell, Kpi } from "@/components/Shell";
import { brl } from "@/lib/xeq";
import { ComContaBase, OrigemConta } from "@/components/ContaBase";
import { resumirConta } from "@/lib/conta-real";

export const Route = createFileRoute("/_authenticated/custos")({
  head: () => ({
    meta: [
      { title: "Custo por procedimento — XEQ" },
      { name: "description", content: "Custo médio de cada procedimento a partir das contas analisadas, base para cirurgias em pacote." },
      { property: "og:title", content: "Custo por procedimento — XEQ" },
      { property: "og:description", content: "Do fee for service ao pacote: fios, gases, diárias, medicamentos e OPME por procedimento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Custos,
});

function Custos() {
  return (
    <Shell title="Custo por procedimento" subtitle="Consumo real das contas analisadas — base para precificar cirurgias em pacote.">
      <ComContaBase>{(c) => {
        const r = resumirConta(c.analise);
        const itens = [...c.analise.itens].sort((a, b) => (b.valorTotal ?? 0) - (a.valorTotal ?? 0));
        return (
          <>
            <OrigemConta c={c} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Kpi label="Contas na amostra" value="1" hint="A média fica confiável com mais contas do mesmo procedimento" />
              <Kpi label="Procedimento" value={c.analise.procedimento || "Não identificado"} />
              <Kpi label="Valor da conta" value={r.totalConta === null ? brl(r.somaItens) : brl(r.totalConta)} hint="Valor cobrado, não custo do hospital" />
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
              <section className="rounded-lg border bg-card p-5">
                <h2 className="mb-4 font-medium">Composição por grupo</h2>
                {r.porGrupo.map((g) => (
                  <div key={g.grupo} className="mb-3">
                    <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{g.grupo}</span><span className="shrink-0 font-mono">{brl(g.valor)}</span></div>
                    <div className="mt-1 h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${(g.valor / Math.max(r.somaItens, 1)) * 100}%` }} /></div>
                  </div>
                ))}
              </section>
              <section className="overflow-x-auto rounded-lg border bg-card p-5">
                <h2 className="mb-4 font-medium">Consumo da conta</h2>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3">Insumo</th><th className="pr-3">Grupo</th><th className="pr-3 text-right">Qtd.</th><th className="text-right">Valor</th></tr></thead>
                  <tbody>
                    {itens.map((i, k) => (
                      <tr key={k} className="border-t">
                        <td className="py-2 pr-3">{i.descricao}</td><td className="pr-3 text-xs">{i.categoria}</td>
                        <td className="pr-3 text-right font-mono">{i.quantidade ?? "—"}</td>
                        <td className="text-right font-mono">{i.valorTotal === null ? "—" : brl(i.valorTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">O custo real do hospital (compra) e a margem do pacote serão calculados quando houver a tabela de custos e mais contas do mesmo procedimento.</p>
          </>
        );
      }}</ComContaBase>
    </Shell>
  );
}
