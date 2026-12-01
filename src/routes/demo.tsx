import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import contas from "@/demo/contas-anonimas.json";
import type { AnaliseConta } from "@/lib/upload-conta";
import { resumirConta } from "@/lib/conta-real";
import { montarPacotes } from "@/lib/pacotes";
import { AlertasConta } from "@/components/AlertasConta";
import { brl } from "@/lib/xeq";

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [
      { title: "Demo — XEQ" },
      { name: "description", content: "Demonstração aberta do XEQ com contas hospitalares reais anonimizadas." },
      { property: "og:title", content: "Demo — XEQ" },
      { property: "og:description", content: "Auditoria de contas hospitalares e custo médio por cirurgia." },
    ],
  }),
  component: Demo,
});

const lista = contas as unknown as AnaliseConta[];
const rotulo = (c: AnaliseConta) => [c.paciente, c.procedimento || "Procedimento não identificado", c.convenio].filter(Boolean).join(" · ");

function Demo() {
  const [aba, setAba] = useState<"contas" | "custos">("contas");
  const [sel, setSel] = useState(lista.length - 1);
  const conta = lista[sel]!;
  const r = resumirConta(conta);
  const pacotes = montarPacotes(lista);
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-sidebar-ink text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-5">
          <span className="font-mono text-xl font-semibold">XEQ<span className="text-white/40">.</span></span>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs">Demo</span>
          <nav className="flex flex-1 gap-1 text-sm">
            {(["contas", "custos"] as const).map((a) => (
              <button key={a} type="button" onClick={() => setAba(a)} className={`rounded-full px-3 py-1.5 ${aba === a ? "bg-white/10 text-white" : "text-white/60"}`}>{a === "contas" ? "Contas" : "Custos"}</button>
            ))}
          </nav>
          <Link to="/auth" className="text-sm text-white/60">Entrar</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-5 py-10">
        <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">Contas hospitalares reais, anonimizadas: sem nome do paciente, sem número da conta e sem imagens dos documentos. Somente leitura.</p>
        {aba === "contas" ? (<>
          <h1 className="text-3xl font-semibold tracking-tight">Contas</h1>
          <label className="block text-sm">Conta analisada
            <select className="mt-1 block w-full rounded-md border bg-card p-2" value={sel} onChange={(e) => setSel(Number(e.target.value))}>
              {lista.map((c, i) => <option key={i} value={i}>{rotulo(c)} — {c.itens.length} itens</option>)}
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card label="Total cobrado" valor={r.totalConta === null ? "—" : brl(r.totalConta)} />
            <Card label="Soma dos itens" valor={brl(r.somaItens)} />
            <Card label="Lançamentos" valor={String(conta.itens.length)} />
          </div>
          <AlertasConta analise={conta} />
          <section className="rounded-lg border bg-card p-5">
            <h2 className="mb-3 font-medium">Composição por grupo</h2>
            <ul className="space-y-1 text-sm">{r.porGrupo.map((g) => <li key={g.grupo} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><span className="min-w-0 break-words">{g.grupo} · {g.itens} itens</span><span className="font-mono">{brl(g.valor)}</span></li>)}</ul>
          </section>
        </>) : (<>
          <h1 className="text-3xl font-semibold tracking-tight">Custos por cirurgia</h1>
          <p className="text-sm text-muted-foreground">Valores médios das contas analisadas · sem margem.</p>
          {pacotes.map((p) => (
            <details key={p.procedimento} className="rounded-lg border bg-card p-5">
              <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-4"><span className="min-w-0 break-words font-medium">{p.procedimento}</span><span className="font-mono text-lg font-semibold">{p.custoTotal === null ? "Sem preço" : brl(p.custoTotal)}</span></summary>
              <ul className="mt-4 space-y-1 text-sm">{p.itens.map((i) => <li key={i.descricao} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><span className="min-w-0 break-words">{i.descricao} · {i.qtdMedia} {i.unidade}</span><span className="font-mono">{i.custoMedio === null ? "sem preço" : brl(i.custoMedio)}</span></li>)}</ul>
            </details>
          ))}
        </>)}
      </main>
    </div>
  );
}

function Card({ label, valor }: { label: string; valor: string }) {
  return <div className="rounded-lg border bg-card p-5"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 font-mono text-2xl font-semibold">{valor}</div></div>;
}
