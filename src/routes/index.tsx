import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell, Kpi } from "@/components/Shell";
import { contas, brl, faturado, perdaConta, perdaItem, type Fonte, type Setor } from "@/lib/xeq";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Visão geral — XEQ" },
      { name: "description", content: "Receita perdida em contas hospitalares de convênio, por setor e fonte documental." },
      { property: "og:title", content: "Visão geral — XEQ" },
      { property: "og:description", content: "Receita perdida em contas hospitalares de convênio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function soma<K extends string>(key: (i: (typeof contas)[number]["itens"][number]) => K) {
  const r: Record<string, number> = {};
  for (const c of contas) for (const i of c.itens) r[key(i)] = (r[key(i)] ?? 0) + perdaItem(i);
  return Object.entries(r).sort((a, b) => b[1] - a[1]);
}

function Barras({ dados }: { dados: [string, number][] }) {
  const max = Math.max(...dados.map((d) => d[1]), 1);
  return (
    <div className="space-y-3">
      {dados.map(([k, v]) => (
        <div key={k}>
          <div className="flex justify-between text-sm"><span>{k}</span><span className="font-mono">{brl(v)}</span></div>
          <div className="mt-1 h-2 rounded bg-muted"><div className="h-2 rounded bg-destructive/80" style={{ width: `${(v / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function Index() {
  const totalFat = contas.reduce((s, c) => s + faturado(c), 0);
  const totalPerda = contas.reduce((s, c) => s + perdaConta(c), 0);
  const comPerda = contas.filter((c) => perdaConta(c) > 0).length;
  return (
    <Shell title="Visão geral" subtitle="Tudo que foi usado no prontuário deve estar na conta do paciente.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Contas analisadas" value={String(contas.length)} hint="Enfermarias e bloco cirúrgico" />
        <Kpi label="Faturado" value={brl(totalFat)} />
        <Kpi label="Receita recuperável" value={brl(totalPerda)} tone="loss" hint={`${((totalPerda / totalFat) * 100).toFixed(1)}% sobre o faturado`} />
        <Kpi label="Contas com divergência" value={`${comPerda} de ${contas.length}`} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-5">
          <h2 className="font-medium mb-4">Perda por fonte documental</h2>
          <Barras dados={soma<Fonte>((i) => i.fonte)} />
        </section>
        <section className="rounded-lg border bg-card p-5">
          <h2 className="font-medium mb-4">Perda por setor</h2>
          <Barras dados={soma<Setor>((i) => i.setor)} />
          <h2 className="font-medium my-4">Perda por categoria</h2>
          <Barras dados={soma((i) => i.categoria)} />
        </section>
      </div>
      <Link to="/auditoria" className="mt-6 inline-block text-sm font-medium text-primary hover:underline">Ver contas com divergência →</Link>
    </Shell>
  );
}
