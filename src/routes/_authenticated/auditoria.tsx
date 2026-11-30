import { createFileRoute } from "@tanstack/react-router";
import { ComContaBase, OrigemConta } from "@/components/ContaBase";
import { resumirConta } from "@/lib/conta-real";
import { Shell } from "@/components/Shell";
import { UploadConta } from "@/components/UploadConta";
import { brl } from "@/lib/xeq";
import { AlertasConta } from "@/components/AlertasConta";
import { MedicacoesEnfermaria } from "@/components/MedicacoesEnfermaria";

export const Route = createFileRoute("/_authenticated/auditoria")({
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
  return (
    <Shell title="Contas" subtitle="Tudo do paciente em um só lugar: cirurgia, enfermaria e conta conferidos.">
      <UploadConta />
      <ComContaBase>{(c) => {
        const r = resumirConta(c.analise);
        return (<>
          <AlertasConta analise={c.analise} />
          <details className="rounded-xl border bg-card p-6">
            <summary className="cursor-pointer list-none font-medium">Enfermaria <span className="ml-1 text-sm font-normal text-muted-foreground">· prescrição, aprazamento e carimbo</span></summary>
            <div className="mt-4"><MedicacoesEnfermaria c={c} /></div>
          </details>
          <details className="group rounded-xl border bg-card p-6">
            <summary className="cursor-pointer list-none font-medium">Divergências de cálculo <span className="ml-1 text-sm font-normal text-muted-foreground">({r.divergencias.length}) · ver detalhes</span></summary>
            <p className="mt-4 mb-4 text-xs text-muted-foreground">Itens em que o total impresso difere de quantidade × valor unitário. Confirme se é taxa/ajuste contratual do convênio ou erro de lançamento.</p>
            <OrigemConta c={c} />
            {r.naoIdentificado !== null && Math.abs(r.naoIdentificado) > 0.01 && (
              <p className="mb-4 rounded-md bg-destructive/5 p-3 text-sm text-destructive">Os itens lidos somam {brl(r.somaItens)}, mas o total da conta é {brl(r.totalConta ?? 0)}: {brl(r.naoIdentificado)} não foram identificados item a item (páginas ilegíveis, honorários ou grupos não fotografados).</p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3">Item</th><th className="pr-3 text-right">Qtd.</th><th className="pr-3 text-right">Unitário</th><th className="pr-3 text-right">Total impresso</th><th className="text-right">Diferença</th></tr></thead>
                <tbody>
                  {r.divergencias.map(({ item: i, diferenca }, k) => (
                    <tr key={k} className="border-t">
                      <td className="py-2 pr-3">{i.descricao}<div className="text-xs text-muted-foreground">{i.categoria}</div></td>
                      <td className="pr-3 text-right font-mono">{i.quantidade}</td>
                      <td className="pr-3 text-right font-mono">{brl(i.valorUnitario ?? 0)}</td>
                      <td className="pr-3 text-right font-mono">{brl(i.valorTotal ?? 0)}</td>
                      <td className={`text-right font-mono ${diferenca > 0 ? "text-destructive" : "text-primary"}`}>{brl(diferenca)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>);
      }}</ComContaBase>
    </Shell>
  );
}
