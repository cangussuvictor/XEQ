import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Shell, Kpi } from "@/components/Shell";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/xeq";
import { montarPainel, type ContaPainel } from "@/lib/painel";
import type { AnaliseConta } from "@/lib/upload-conta";
import type { ResultadoAuditoria } from "@/lib/auditoria-documental";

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

const painelQuery = {
  queryKey: ["painel-gestor"],
  queryFn: async (): Promise<ContaPainel[]> => {
    const { data, error } = await supabase.from("contas_enviadas")
      .select("id, created_at, status, procedimento, convenio, paciente, nome_arquivo, total_cobrado, analise, auditoria_documental")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data.map((c) => ({
      id: c.id, status: c.status, criadaEm: c.created_at,
      rotulo: [c.paciente, c.procedimento, c.convenio].filter(Boolean).join(" · ") || c.nome_arquivo,
      total: c.total_cobrado === null ? null : Number(c.total_cobrado),
      analise: (c.analise as unknown as AnaliseConta) ?? null,
      resultado: ((c.auditoria_documental as unknown as { resultado?: ResultadoAuditoria } | null)?.resultado) ?? null,
    }));
  },
};

const corPrioridade = { alta: "bg-destructive", media: "bg-primary", baixa: "bg-muted-foreground" } as const;
const nomePrioridade = { alta: "Urgente", media: "Hoje", baixa: "Quando der" } as const;

function Painel() {
  const sessao = useQuery({ queryKey: ["sessao"], queryFn: async () => (await supabase.auth.getUser()).data.user });
  const q = useQuery({ ...painelQuery, enabled: !!sessao.data });
  if (sessao.isPending) return null;
  if (!sessao.data) return <p className="text-sm">Entre para ver as contas do hospital. <Link to="/auth" className="font-medium text-primary underline">Entrar</Link></p>;
  if (q.isPending) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (q.isError) return <p className="text-sm text-destructive">Não foi possível carregar as contas. Recarregue a página.</p>;
  const p = montarPainel(q.data);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-4">
        <Kpi label="A recuperar" value={brl(p.aRecuperar)} tone="ok" hint="Usado e não cobrado" />
        <Kpi label="Risco de glosa" value={brl(p.riscoGlosa)} tone="loss" hint="Cobrado sem documento" />
        <Kpi label="Contas com pendência" value={String(p.contasComPendencia)} hint={`de ${p.analisadas} analisadas`} />
        <Kpi label="Ações abertas" value={String(p.acoes.length)} hint={`${p.acoes.filter((a) => a.prioridade === "alta").length} urgentes`} />
      </div>
      <section className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <h2 className="font-medium">O que fazer agora</h2>
          <Link to="/auditoria" className="text-sm font-medium text-primary hover:underline">Abrir contas →</Link>
        </div>
        {p.acoes.length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted-foreground">Nenhuma pendência. Envie uma nova conta em Contas.</p>
        ) : (
          <ul className="divide-y">
            {p.acoes.slice(0, 12).map((a, i) => (
              <li key={i}>
                <Link to="/auditoria" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-6 py-3 hover:bg-muted/50">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${corPrioridade[a.prioridade]}`} title={nomePrioridade[a.prioridade]} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{a.titulo}</div>
                      <div className="truncate text-xs text-muted-foreground">{a.conta}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    {a.valor !== null && <div className="font-mono text-sm">{brl(a.valor)}</div>}
                    <div className="text-xs text-muted-foreground">{nomePrioridade[a.prioridade]}</div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {p.acoes.length > 12 && <p className="border-t px-6 py-3 text-xs text-muted-foreground">+ {p.acoes.length - 12} ações em Contas</p>}
      </section>
    </>
  );
}

function Index() {
  return (
    <Shell title="Início" subtitle="O que precisa ser feito, do mais urgente ao menos urgente.">
      <ClientOnly fallback={null}><Painel /></ClientOnly>
    </Shell>
  );
}
