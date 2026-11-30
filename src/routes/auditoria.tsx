import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { UploadConta } from "@/components/UploadConta";
import { contas, brl, faturado, perdaConta, perdaItem } from "@/lib/xeq";

export const Route = createFileRoute("/auditoria")({
  head: () => ({
    meta: [
      { title: "Auditoria de contas — XEQ" },
      { name: "description", content: "Cruzamento de prontuário médico, enfermagem, farmácia e OPME com a conta do convênio." },
      { property: "og:title", content: "Auditoria de contas — XEQ" },
      { property: "og:description", content: "Itens usados e não cobrados em cada conta hospitalar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Auditoria,
});

function Auditoria() {
  const [sel, setSel] = useState(contas[0]?.id ?? "");
  const conta = contas.find((c) => c.id === sel) ?? contas[0]!;
  return (
    <Shell title="Auditoria de contas" subtitle="Cada item registrado nos documentos clínicos é conferido contra o que foi cobrado (fee for service).">
      <ClientOnly fallback={null}><UploadConta /></ClientOnly>
      <div className="mb-4">
        <h2 className="text-lg font-semibold tracking-tight">Contas de demonstração</h2>
        <p className="mt-1 text-sm text-muted-foreground">Exemplos didáticos para explorar a auditoria — não são os arquivos enviados acima.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <ul className="space-y-2">
          {[...contas].sort((a, b) => perdaConta(b) - perdaConta(a)).map((c) => (
            <li key={c.id}>
              <button onClick={() => setSel(c.id)}
                className={`w-full text-left rounded-lg border p-3 bg-card ${c.id === sel ? "border-primary ring-2 ring-primary/20" : "hover:border-foreground/20"}`}>
                <div className="flex justify-between text-xs text-muted-foreground"><span className="font-mono">{c.id}</span><span>{c.convenio}</span></div>
                <div className="text-sm font-medium mt-1">{c.procedimento}</div>
                <div className="text-sm font-mono text-destructive mt-1">{brl(perdaConta(c))} não cobrado</div>
              </button>
            </li>
          ))}
        </ul>
        <section className="rounded-lg border bg-card p-5 min-w-0">
          <div className="flex flex-wrap justify-between gap-2 mb-4">
            <div>
              <h2 className="font-medium">{conta.procedimento}</h2>
              <p className="text-xs text-muted-foreground">{conta.paciente} · {conta.convenio} · {conta.dias} diária(s)</p>
            </div>
            <div className="text-right text-sm">
              <div>Faturado <span className="font-mono">{brl(faturado(conta))}</span></div>
              <div className="text-destructive">Recuperável <span className="font-mono">{brl(perdaConta(conta))}</span></div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground text-left">
                <tr><th className="py-2 pr-3">Item</th><th className="pr-3">Fonte</th><th className="pr-3">Setor</th><th className="pr-3 text-right">Usado</th><th className="pr-3 text-right">Cobrado</th><th className="text-right">Diferença</th></tr>
              </thead>
              <tbody>
                {conta.itens.map((i) => {
                  const p = perdaItem(i);
                  return (
                    <tr key={i.descricao} className={`border-t ${p > 0 ? "bg-destructive/5" : ""}`}>
                      <td className="py-2 pr-3">{i.descricao}<div className="text-xs text-muted-foreground">{i.categoria}</div></td>
                      <td className="pr-3">{i.fonte}</td>
                      <td className="pr-3">{i.setor}</td>
                      <td className="pr-3 text-right font-mono">{i.qtdUsada}</td>
                      <td className="pr-3 text-right font-mono">{i.qtdCobrada}</td>
                      <td className={`text-right font-mono ${p > 0 ? "text-destructive font-medium" : "text-primary"}`}>{p > 0 ? brl(p) : "OK"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </Shell>
  );
}
