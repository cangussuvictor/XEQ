import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Shell, Kpi } from "@/components/Shell";
import { brl } from "@/lib/xeq";
import { lerAprazamento } from "@/lib/prontuario.functions";
import { ComContaBase, OrigemConta } from "@/components/ContaBase";
import { ehMedicamento, separarCategoria, type ContaBase } from "@/lib/conta-real";

export const Route = createFileRoute("/_authenticated/enfermaria")({
  head: () => ({
    meta: [
      { title: "Cruzamento na enfermaria — XEQ" },
      { name: "description", content: "Prescrição, farmácia, folha de enfermagem e aprazamento com carimbo cruzados para cada medicação da internação." },
      { property: "og:title", content: "Cruzamento na enfermaria — XEQ" },
      { property: "og:description", content: "Seguimento do paciente: o que foi prescrito, dispensado, administrado e cobrado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Enfermaria,
});

const paraDataUrl = (f: File) => new Promise<string>((ok, erro) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = erro; r.readAsDataURL(f);
});

function Enfermaria() {
  return (
    <Shell title="Cruzamento na enfermaria" subtitle="Seguimento do paciente: prescrição × farmácia × técnica × aprazamento com carimbo × conta.">
      <ComContaBase>{(c) => <Medicacoes c={c} />}</ComContaBase>
    </Shell>
  );
}

function Medicacoes({ c }: { c: ContaBase }) {
  const meds = c.analise.itens.filter(ehMedicamento);
  const nomes = [...new Set(meds.map((m) => m.descricao))].slice(0, 50);
  const ler = useServerFn(lerAprazamento);
  const m = useMutation({ mutationFn: (pdf: string) => ler({ data: { pdf, medicacoes: nomes } }) });
  const aprazado = (nome: string) => m.data?.itens.find((i) => i.nome.toLowerCase() === nome.toLowerCase());
  const total = meds.reduce((s, x) => s + (x.valorTotal ?? 0), 0);
  return (
    <>
      <OrigemConta c={c} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Kpi label="Medicações cobradas" value={String(meds.length)} hint={`${nomes.length} medicamentos diferentes`} />
        <Kpi label="Valor em medicações" value={brl(total)} hint="Conforme impresso na conta" />
      </div>
      <section className="mb-4 rounded-lg border bg-card p-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <p className="min-w-0 text-sm text-muted-foreground">Para cruzar com prescrição e aprazamento com carimbo, envie o prontuário impresso deste paciente.</p>
          <label className="shrink-0 cursor-pointer rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
            {m.isPending ? "Lendo prontuário…" : "Enviar prontuário (PDF)"}
            <input type="file" accept="application/pdf" className="sr-only" disabled={m.isPending || nomes.length === 0} aria-label="Prontuário impresso em PDF"
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) m.mutate(await paraDataUrl(f)); }} />
          </label>
        </div>
        {m.data?.erro && <p className="mt-2 text-sm text-destructive">{m.data.erro}</p>}
        {m.isError && <p className="mt-2 text-sm text-destructive">Não foi possível ler o prontuário. Tente novamente.</p>}
      </section>
      <section className="overflow-x-auto rounded-lg border bg-card p-5">
        <h3 className="mb-3 text-sm font-medium">Medicações da conta</h3>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 pr-3">Medicação</th><th className="pr-3">Dia</th><th className="pr-3 text-right">Cobrado</th><th className="pr-3 text-right">Valor</th><th className="text-right">Aprazamento c/ carimbo</th></tr></thead>
          <tbody>
            {meds.map((x, k) => {
              const a = aprazado(x.descricao);
              return (
                <tr key={k} className="border-t">
                  <td className="py-2 pr-3">{x.descricao}</td>
                  <td className="pr-3 text-xs">{separarCategoria(x.categoria).data ?? "—"}</td>
                  <td className="pr-3 text-right font-mono">{x.quantidade ?? "—"}</td>
                  <td className="pr-3 text-right font-mono">{x.valorTotal === null ? "—" : brl(x.valorTotal)}</td>
                  <td className="text-right text-xs">{a ? `${a.checadasComCarimbo} com carimbo · ${a.checadasSemCarimbo} sem` : "Aguardando prontuário"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">Só é faturável a aplicação checada no prontuário impresso com carimbo da técnica. Preços Brasíndice entram quando o arquivo do hospital for carregado.</p>
      </section>
    </>
  );
}
