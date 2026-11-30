import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { EtiquetaOpme } from "@/components/EtiquetaOpme";
import { brl } from "@/lib/xeq";
import { cirurgias, cruzar, documentos, divergenciasCirurgia, impactoCirurgia } from "@/lib/cruzamento";

export const Route = createFileRoute("/cruzamento")({
  head: () => ({
    meta: [
      { title: "Cruzamento de documentos — XEQ" },
      { name: "description", content: "Descrição cirúrgica, ficha anestésica, farmácia, enfermagem e OPME conferidas entre si em cada cirurgia." },
      { property: "og:title", content: "Cruzamento de documentos — XEQ" },
      { property: "og:description", content: "Divergências entre os documentos-chave da jornada cirúrgica." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Cruzamento,
});

function Cruzamento() {
  const [sel, setSel] = useState(cirurgias[0]?.id ?? "");
  const c = cirurgias.find((x) => x.id === sel) ?? cirurgias[0]!;
  const divs = divergenciasCirurgia(c);
  return (
    <Shell title="Cruzamento de documentos" subtitle="Primeira etapa da auditoria cirúrgica: os cinco documentos-chave precisam bater entre si.">
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <ul className="space-y-2">
          {cirurgias.map((x) => (
            <li key={x.id}>
              <button onClick={() => setSel(x.id)}
                className={`w-full text-left rounded-lg border p-3 bg-card ${x.id === sel ? "border-primary ring-2 ring-primary/20" : "hover:border-foreground/20"}`}>
                <div className="flex justify-between text-xs text-muted-foreground"><span className="font-mono">{x.id}</span><span>{x.data}</span></div>
                <div className="text-sm font-medium mt-1">{x.procedimento}</div>
                <div className="text-sm mt-1">{divergenciasCirurgia(x).length} divergência(s) · <span className="font-mono text-destructive">{brl(impactoCirurgia(x))}</span></div>
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-4 min-w-0">
          <section className="rounded-lg border bg-card p-5">
            <h2 className="font-medium">{c.procedimento}</h2>
            <p className="text-xs text-muted-foreground">{c.paciente} · {c.convenio} · Cirurgião {c.cirurgiao} · Anestesista {c.anestesista}</p>
            <h3 className="text-sm font-medium mt-5 mb-2">Divergências encontradas</h3>
            {divs.length === 0 ? <p className="text-sm text-primary">Todos os documentos batem.</p> : (
              <ul className="space-y-2">
                {divs.map((d) => (
                  <li key={d.descricao + d.documento} className="rounded-md bg-destructive/5 border border-destructive/20 p-3 text-sm grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                    <div className="min-w-0"><div className="font-medium">{d.descricao}</div><div className="text-muted-foreground">{d.mensagem}</div></div>
                    <div className="font-mono text-destructive shrink-0">{brl(d.impacto)}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {c.registros.some((r) => r.etiqueta) && (
            <section className="rounded-lg border bg-card p-5">
              <h3 className="text-sm font-medium">Etiquetas de OPME</h3>
              <p className="text-xs text-muted-foreground mb-3">Envie a foto da etiqueta guardada: lote, série e registro ANVISA são lidos e conferidos com o registro da ala de OPME.</p>
              <div className="space-y-3">
                {c.registros.map((r) => r.etiqueta && <EtiquetaOpme key={c.id + r.descricao} descricao={r.descricao} registrada={r.etiqueta} />)}
              </div>
            </section>
          )}
          <section className="rounded-lg border bg-card p-5">
            <h3 className="text-sm font-medium mb-3">Quantidade registrada em cada documento</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground text-left">
                  <tr><th className="py-2 pr-3">Item</th>{documentos.map((d) => <th key={d} className="pr-3 text-right">{d}</th>)}</tr>
                </thead>
                <tbody>
                  {c.registros.map((r) => {
                    const faltando = new Set(cruzar(r).map((d) => d.documento));
                    return (
                      <tr key={r.descricao} className="border-t">
                        <td className="py-2 pr-3">{r.descricao}<div className="text-xs text-muted-foreground">{r.categoria}</div></td>
                        {documentos.map((d) => (
                          <td key={d} className={`pr-3 text-right font-mono ${faltando.has(d) ? "text-destructive font-medium" : r.esperado.includes(d) ? "" : "text-muted-foreground/50"}`}>
                            {r.esperado.includes(d) || r.qtd[d] ? (r.qtd[d] ?? "—") : "·"}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Em vermelho: documento que deveria registrar o item e registra menos que os demais. "·" = documento que não precisa registrar o item.</p>
          </section>
        </div>
      </div>
    </Shell>
  );
}
