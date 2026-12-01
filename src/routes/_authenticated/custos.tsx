import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/xeq";
import { montarPacotes } from "@/lib/pacotes";
import type { AnaliseConta } from "@/lib/upload-conta";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/custos")({
  head: () => ({
    meta: [
      { title: "Custos por cirurgia — XEQ" },
      { name: "description", content: "Custo médio de cada cirurgia a partir das contas analisadas, base para pacotes cirúrgicos." },
      { property: "og:title", content: "Custos por cirurgia — XEQ" },
      { property: "og:description", content: "Materiais e custos de cada cirurgia para migrar do fee for service ao pacote." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Custos,
});

const pacotesQuery = {
  queryKey: ["conta-base", "pacotes"],
  queryFn: async () => {
    const { data, error } = await supabase.from("contas_enviadas").select("analise").eq("status", "concluida").not("analise", "is", null);
    if (error) throw error;
    const contas = data.map((c) => c.analise as unknown as AnaliseConta);
    return { pacotes: montarPacotes(contas), referencias: contas.length, semProcedimento: contas.filter((c) => !c.procedimento?.trim()).length };
  },
};

function Custos() {
  const q = useQuery(pacotesQuery);
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <Shell title="Custos" subtitle="Valores médios de referência das contas enviadas · sem margem">
      {q.isPending && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {q.isError && <p className="text-sm text-destructive">Não foi possível carregar os custos.</p>}
      {q.data && <p className="mb-4 text-sm text-muted-foreground">Base: {q.data.referencias} contas analisadas · preços registrados nas contas (referência Brasíndice), não custos de aquisição.{q.data.semProcedimento > 0 && ` ${q.data.semProcedimento} sem procedimento identificado: preços usados como referência, sem compor a média por cirurgia.`}</p>}
      {q.data?.pacotes.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma cirurgia identificada nas contas analisadas.</p>}
      <div className="space-y-3">
        {q.data?.pacotes.map((p) => (
          <section key={p.procedimento} className="rounded-lg border bg-card">
            <Button variant="ghost" type="button" aria-expanded={aberto === p.procedimento} onClick={() => setAberto(aberto === p.procedimento ? null : p.procedimento)}
              className="grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 whitespace-normal p-5 text-left">
              <div className="min-w-0">
                <div className="break-words font-medium">{p.procedimento}</div>
                <div className="text-xs text-muted-foreground">{p.contas} {p.contas === 1 ? "conta" : "contas"} · {p.itens.length} itens</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-mono text-xl font-semibold">{p.custoTotal === null ? "Sem preço" : brl(p.custoTotal)}</div>
                <div className="text-xs text-muted-foreground">{p.semPreco > 0 ? "média parcial" : "valor total médio"}</div>
              </div>
            </Button>
            {aberto === p.procedimento && (
              <div className="border-t p-5">
                <div className="mb-5 flex flex-wrap gap-2">
                  {p.grupos.map((g) => <span key={g.grupo} className="rounded-full bg-muted px-3 py-1 text-xs">{g.grupo} · <span className="font-mono">{g.custo === null ? "Pendente" : brl(g.custo)}</span></span>)}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3">Item</th><th className="pr-3">Grupo</th><th className="pr-3 text-right">Qtd. média</th><th className="pr-3 text-right">Preço unit. médio</th><th className="text-right">Valor médio</th></tr></thead>
                    <tbody>
                      {p.itens.map((i) => (
                        <tr key={`${i.descricao}|${i.unidade}`} className="border-t">
                          <td className="py-2 pr-3">{i.descricao}</td><td className="pr-3 text-xs">{i.grupo}</td>
                          <td className="pr-3 text-right font-mono">{i.qtdMedia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} {i.unidade}</td>
                          <td className="pr-3 text-right font-mono">{i.valorUnitarioMedio === null ? "Sem referência" : brl(i.valorUnitarioMedio)}{i.referencias > 0 && <div className="text-xs text-muted-foreground">{i.referencias} registros</div>}</td>
                          <td className="text-right font-mono">{i.custoMedio === null ? "Pendente" : brl(i.custoMedio)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr className="border-t font-medium"><td className="py-2" colSpan={4}>{p.semPreco > 0 ? "Total médio parcial" : "Total médio"}</td><td className="text-right font-mono">{p.custoTotal === null ? "Pendente" : brl(p.custoTotal)}</td></tr></tfoot>
                  </table>
                </div>
                {p.contas === 1 && <p className="mt-3 text-xs text-muted-foreground">Baseado em 1 conta. A média fica mais confiável com mais contas da mesma cirurgia.</p>}
                {p.semPreco > 0 && <p className="mt-3 text-xs text-destructive">{p.semPreco} itens com preço ou unidade pendente. Total incompleto; não usar para fechar o pacote.</p>}
              </div>
            )}
          </section>
        ))}
      </div>
    </Shell>
  );
}
