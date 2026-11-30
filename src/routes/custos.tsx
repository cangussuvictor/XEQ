import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Shell, Kpi } from "@/components/Shell";
import { contas, brl, custosPorProcedimento } from "@/lib/xeq";

export const Route = createFileRoute("/custos")({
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
  const [margem, setMargem] = useState(25);
  const dados = custosPorProcedimento(contas, margem / 100);
  const [sel, setSel] = useState(dados[0]?.procedimento ?? "");
  const p = dados.find((d) => d.procedimento === sel) ?? dados[0]!;
  const cats = Object.entries(p.porCategoria).sort((a, b) => b[1] - a[1]);
  return (
    <Shell title="Custo por procedimento" subtitle="Média do que foi realmente usado nas contas analisadas — base para precificar cirurgias em pacote.">
      <div className="flex flex-wrap gap-2 mb-6">
        {dados.map((d) => (
          <button key={d.procedimento} onClick={() => setSel(d.procedimento)}
            className={`rounded-full border px-4 py-1.5 text-sm ${d.procedimento === p.procedimento ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-foreground/30"}`}>
            {d.procedimento}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Contas na amostra" value={String(p.casos)} />
        <Kpi label="Permanência média" value={`${p.diasMedios.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`} />
        <Kpi label="Custo médio" value={brl(p.custoMedio)} />
        <Kpi label="Pacote sugerido" value={brl(p.pacoteSugerido)} tone="ok" hint={`Custo + ${margem}% de margem`} />
      </div>
      <label className="mt-6 flex items-center gap-3 text-sm">
        Margem do pacote
        <input type="range" min={0} max={60} value={margem} onChange={(e) => setMargem(Number(e.target.value))} className="accent-primary w-48" />
        <span className="font-mono">{margem}%</span>
      </label>
      <div className="mt-6 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className="rounded-lg border bg-card p-5">
          <h2 className="font-medium mb-4">Composição do custo</h2>
          {cats.map(([k, v]) => (
            <div key={k} className="mb-3">
              <div className="flex justify-between text-sm"><span>{k}</span><span className="font-mono">{brl(v)}</span></div>
              <div className="mt-1 h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${(v / p.custoMedio) * 100}%` }} /></div>
            </div>
          ))}
        </section>
        <section className="rounded-lg border bg-card p-5 overflow-x-auto">
          <h2 className="font-medium mb-4">Consumo médio por cirurgia</h2>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground text-left"><tr><th className="py-2">Insumo</th><th>Categoria</th><th className="text-right">Qtd. média</th><th className="text-right">Custo médio</th></tr></thead>
            <tbody>
              {[...p.insumos].sort((a, b) => b.custoMedio - a.custoMedio).map((i) => (
                <tr key={i.descricao} className="border-t">
                  <td className="py-2">{i.descricao}</td><td>{i.categoria}</td>
                  <td className="text-right font-mono">{i.qtdMedia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                  <td className="text-right font-mono">{brl(i.custoMedio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Shell>
  );
}
