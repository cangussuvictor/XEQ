import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Shell, Kpi } from "@/components/Shell";
import { ComContaBase, OrigemConta } from "@/components/ContaBase";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/xeq";
import { resumirConta } from "@/lib/conta-real";
import { AlertasConta } from "@/components/AlertasConta";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Visão geral — XEQ" },
      { name: "description", content: "Integridade da receita em contas hospitalares de convênio." },
      { property: "og:title", content: "Visão geral — XEQ" },
      { property: "og:description", content: "Integridade da receita em contas hospitalares de convênio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Barras({ dados }: { dados: { grupo: string; valor: number }[] }) {
  const max = Math.max(...dados.map((d) => d.valor), 1);
  return (
    <div className="space-y-3">
      {dados.map((d) => (
        <div key={d.grupo}>
          <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate">{d.grupo}</span><span className="shrink-0 font-mono">{brl(d.valor)}</span></div>
          <div className="mt-1 h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${(d.valor / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function Painel() {
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: async () => (await supabase.auth.getUser()).data.user });
  if (sessao.isPending) return null;
  if (!sessao.data) return <p className="text-sm">Entre para ver as contas do hospital. <Link to="/auth" className="font-medium text-primary underline">Entrar</Link></p>;
  return (
    <ComContaBase>{(c) => {
      const r = resumirConta(c.analise);
      const somaDif = r.divergencias.reduce((s, d) => s + d.diferenca, 0);
      return (
        <>
          <OrigemConta c={c} />
          <AlertasConta analise={c.analise} limite={5} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Total da conta" value={r.totalConta === null ? "Não identificado" : brl(r.totalConta)} />
            <Kpi label="Itens lidos" value={String(c.analise.itens.length)} hint={`Somam ${brl(r.somaItens)}`} />
            <Kpi label="Não identificado nos itens" value={r.naoIdentificado === null ? "—" : brl(r.naoIdentificado)} tone="loss" hint="Total da conta menos itens lidos" />
            <Kpi label="Cálculos divergentes" value={String(r.divergencias.length)} hint={`Total ≠ qtd × unitário · ${brl(somaDif)}`} />
          </div>
          <section className="mt-6 rounded-lg border bg-card p-5">
            <h2 className="mb-4 font-medium">Composição da conta por grupo</h2>
            <Barras dados={r.porGrupo} />
          </section>
          <Link to="/auditoria" className="mt-6 inline-block text-sm font-medium text-primary hover:underline">Ver itens e divergências →</Link>
        </>
      );
    }}</ComContaBase>
  );
}

function Index() {
  return (
    <Shell title="Visão geral" subtitle="Tudo que foi usado no prontuário deve estar na conta do paciente.">
      <ClientOnly fallback={null}><Painel /></ClientOnly>
    </Shell>
  );
}
