import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/xeq";
import { montarPacotes } from "@/lib/pacotes";
import type { AnaliseConta } from "@/lib/upload-conta";

export const Route = createFileRoute("/_authenticated/custos")({
  head: () => ({
    meta: [
      { title: "Custos por cirurgia — XEQ" },
      { name: "description", content: "Custo médio de cada cirurgia a partir das contas analisadas, base para pacotes cirúrgicos." },
      { property: "og:title", content: "Custos por cirurgia — XEQ" },
      { property: "og:description", content: "Materiais e custos de cada cirurgia para migrar do fee for service ao pacote." },
    ],
  }),
  component: Custos,
});

const pacotesQuery = {
  queryKey: ["conta-base", "pacotes"],
  queryFn: async () => {
    const { data, error } = await supabase.from("contas_enviadas").select("analise").eq("status", "concluida").not("analise", "is", null);
    if (error) throw error;
    return montarPacotes(data.map((c) => c.analise as unknown as AnaliseConta));
  },
};

function Custos() {
  const q = useQuery(pacotesQuery);
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <Shell title="Custos" subtitle="Custo médio de cada cirurgia, com os materiais usados. Base para os pacotes cirúrgicos.">
      {q.isPending && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {q.isError && <p className="text-sm text-destructive">Não foi possível carregar os custos.</p>}
      {q.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta analisada ainda.</p>}
      <div className="space-y-3">
        {q.data?.map((p) => (
          <section key={p.procedimento} className="rounded-xl border bg-card">
            <button type="button" onClick={() => setAberto(aberto === p.procedimento ? null : p.procedimento)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-5 text-left">
              <div className="min-w-0">
                <div className="truncate font-medium">{p.procedimento}</div>
                <div className="text-xs text-muted-foreground">{p.contas} {p.contas === 1 ? "conta" : "contas"} · {p.itens.length} itens</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-mono text-xl font-semibold">{brl(p.custoTotal)}</div>
                <div className="text-xs text-muted-foreground">custo total médio</div>
              </div>
            </button>
            {aberto === p.procedimento && (
              <div className="border-t p-5">
                <div className="mb-5 flex flex-wrap gap-2">
                  {p.grupos.map((g) => <span key={g.grupo} className="rounded-full bg-muted px-3 py-1 text-xs">{g.grupo} · <span className="font-mono">{brl(g.custo)}</span></span>)}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3">Material</th><th className="pr-3">Grupo</th><th className="pr-3 text-right">Qtd. média</th><th className="text-right">Custo médio</th></tr></thead>
                    <tbody>
                      {p.itens.map((i) => (
                        <tr key={i.descricao} className="border-t">
                          <td className="py-2 pr-3">{i.descricao}</td><td className="pr-3 text-xs">{i.grupo}</td>
                          <td className="pr-3 text-right font-mono">{i.qtdMedia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</td>
                          <td className="text-right font-mono">{brl(i.custoMedio)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr className="border-t font-medium"><td className="py-2" colSpan={3}>Total</td><td className="text-right font-mono">{brl(p.custoTotal)}</td></tr></tfoot>
                  </table>
                </div>
                {p.contas === 1 && <p className="mt-3 text-xs text-muted-foreground">Baseado em 1 conta. A média fica mais confiável com mais contas da mesma cirurgia.</p>}
              </div>
            )}
          </section>
        ))}
      </div>
    </Shell>
  );
}
