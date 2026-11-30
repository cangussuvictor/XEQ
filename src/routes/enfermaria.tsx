import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Shell, Kpi } from "@/components/Shell";
import { brl } from "@/lib/xeq";
import { lerAprazamento } from "@/lib/prontuario.functions";
import {
  ampolasPorAplicacao, aplicacoesPorDia, checarExame, cruzarMedicacao, internacoes, quantidadeFaturavel, quantidadePrescrita,
  receitaPerdida, riscoGlosa, type Medicacao,
} from "@/lib/enfermaria";

export const Route = createFileRoute("/enfermaria")({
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
  const base = internacoes[0]!;
  const [meds, setMeds] = useState<Medicacao[]>(base.medicacoes);
  const ler = useServerFn(lerAprazamento);
  const m = useMutation({
    mutationFn: (pdf: string) => ler({ data: { pdf, medicacoes: base.medicacoes.map((x) => x.nome) } }),
    onSuccess: (r) => {
      if (r.erro) return;
      setMeds(base.medicacoes.map((x) => {
        const it = r.itens.find((i) => i.nome.toLowerCase() === x.nome.toLowerCase());
        return it ? { ...x, aprazadasComCarimbo: it.checadasComCarimbo } : x;
      }));
    },
  });
  const perdida = meds.reduce((s, x) => s + receitaPerdida(x), 0)
    + base.exames.reduce((s, e) => s + (checarExame(e) === "Solicitado e realizado, mas não cobrado" ? e.preco : 0), 0)
    + base.materiais.reduce((s, x) => s + Math.max(0, Math.min(x.liberadoFarmacia, x.registradoEnfermagem) - x.cobradoConta) * x.precoUnit, 0);
  const glosa = meds.reduce((s, x) => s + riscoGlosa(x), 0);
  const divs = meds.flatMap(cruzarMedicacao);
  return (
    <Shell title="Cruzamento na enfermaria" subtitle="Seguimento do paciente: prescrição × farmácia × técnica × aprazamento com carimbo × conta.">
      <section className="rounded-lg border bg-card p-5 mb-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
          <div className="min-w-0">
            <h2 className="font-medium">{base.paciente} · {base.diagnostico}</h2>
            <p className="text-xs text-muted-foreground">{base.id} · {base.convenio} · {base.leito} · {base.periodo}</p>
          </div>
          <label className="shrink-0 cursor-pointer rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
            {m.isPending ? "Lendo prontuário…" : "Enviar prontuário impresso (PDF)"}
            <input type="file" accept="application/pdf" className="sr-only" disabled={m.isPending} aria-label="Prontuário impresso em PDF"
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) m.mutate(await paraDataUrl(f)); }} />
          </label>
        </div>
        {m.data?.erro && <p className="text-sm text-destructive mt-2">{m.data.erro}</p>}
        {m.isError && <p className="text-sm text-destructive mt-2">Não foi possível ler o prontuário. Tente novamente.</p>}
        {m.data && !m.data.erro && <p className="text-sm text-primary mt-2">Aprazamentos com carimbo lidos do PDF e aplicados abaixo.</p>}
        <div className="flex flex-wrap gap-2 mt-4">
          {base.documentos.map((d) => (
            <span key={d.nome} className={`text-xs rounded-full border px-2.5 py-1 ${d.presente ? "" : "border-destructive/40 text-destructive bg-destructive/5"}`}>
              {d.presente ? "✓" : "✗"} {d.nome}{d.presente ? "" : " — ausente no prontuário"}
            </span>
          ))}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3 mb-4">
        <Kpi label="Receita a recuperar" value={brl(perdida)} tone="loss" hint="Administrado/realizado e não cobrado" />
        <Kpi label="Risco de glosa" value={brl(glosa)} hint="Cobrado sem aprazamento com carimbo" />
        <Kpi label="Divergências de medicação" value={String(divs.length)} />
      </div>

      <section className="rounded-lg border bg-card p-5 mb-4">
        <h3 className="text-sm font-medium mb-3">Medicações: quantidade calculada pela prescrição</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground text-left">
              <tr><th className="py-2 pr-3">Medicação</th><th className="pr-3">Prescrição</th><th className="pr-3 text-right">Prescrito</th><th className="pr-3 text-right">Farmácia</th><th className="pr-3 text-right">Técnica</th><th className="pr-3 text-right">Aprazamento c/ carimbo</th><th className="pr-3 text-right">Conta</th><th className="text-right">A recuperar</th></tr>
            </thead>
            <tbody>
              {meds.map((x) => {
                const p = quantidadePrescrita(x); const conf = x.aprazadasComCarimbo * ampolasPorAplicacao(x); const fat = quantidadeFaturavel(x);
                const c = (v: number, e: number) => `pr-3 text-right font-mono ${v !== e ? "text-destructive font-medium" : ""}`;
                return (
                  <tr key={x.nome} className="border-t">
                    <td className="py-2 pr-3">{x.nome}<div className="text-xs text-muted-foreground">{brl(x.precoUnit)}/amp. · preço de exemplo</div></td>
                    <td className="pr-3 text-xs">{x.dose}{x.unidade} {x.intervaloHoras}/{x.intervaloHoras}h · {aplicacoesPorDia(x.intervaloHoras)}x/dia · {x.dias} dias</td>
                    <td className="pr-3 text-right font-mono">{p}</td>
                    <td className={c(x.dispensadoFarmacia, p)}>{x.dispensadoFarmacia}</td>
                    <td className={c(x.registradoTecnica, p)}>{x.registradoTecnica}</td>
                    <td className={c(conf, p)}>{conf}</td>
                    <td className={c(x.cobradoConta, fat)}>{x.cobradoConta}</td>
                    <td className="text-right font-mono text-destructive">{receitaPerdida(x) ? brl(receitaPerdida(x)) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {divs.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm">
            {divs.map((d) => <li key={d.nome + d.documento} className="rounded-md bg-destructive/5 border border-destructive/20 px-3 py-2"><span className="font-medium">{d.nome}:</span> {d.mensagem}</li>)}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Só é faturável a aplicação checada no prontuário impresso com carimbo da técnica. Valores das medicações seguirão o Brasíndice atualizado quando o arquivo do hospital for carregado.</p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-5">
          <h3 className="text-sm font-medium mb-3">Exames solicitados</h3>
          <ul className="space-y-2 text-sm">
            {base.exames.map((e) => { const a = checarExame(e); return (
              <li key={e.nome} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t pt-2">
                <span className="min-w-0">{e.nome}{a && <span className="block text-xs text-destructive">{a}</span>}</span>
                <span className={`font-mono ${a ? "text-destructive" : "text-primary"}`}>{a ? brl(e.preco) : "OK"}</span>
              </li>); })}
          </ul>
        </section>
        <section className="rounded-lg border bg-card p-5">
          <h3 className="text-sm font-medium mb-3">Materiais liberados pela farmácia</h3>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground text-left"><tr><th className="py-1 pr-3">Material</th><th className="pr-3 text-right">Farmácia</th><th className="pr-3 text-right">Enfermagem</th><th className="text-right">Conta</th></tr></thead>
            <tbody>
              {base.materiais.map((x) => { const ref = Math.min(x.liberadoFarmacia, x.registradoEnfermagem); return (
                <tr key={x.nome} className="border-t">
                  <td className="py-2 pr-3">{x.nome}</td>
                  <td className={`pr-3 text-right font-mono ${x.liberadoFarmacia !== x.registradoEnfermagem ? "text-destructive" : ""}`}>{x.liberadoFarmacia}</td>
                  <td className={`pr-3 text-right font-mono ${x.liberadoFarmacia !== x.registradoEnfermagem ? "text-destructive" : ""}`}>{x.registradoEnfermagem}</td>
                  <td className={`text-right font-mono ${x.cobradoConta < ref ? "text-destructive font-medium" : ""}`}>{x.cobradoConta}</td>
                </tr>); })}
            </tbody>
          </table>
        </section>
      </div>
    </Shell>
  );
}
