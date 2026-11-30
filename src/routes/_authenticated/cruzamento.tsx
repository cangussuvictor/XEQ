import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cirurgiasQuery, criarCirurgia, inserirRegistros, salvarQuantidade, type RegistroSalvo } from "@/lib/cirurgias";
import { Shell } from "@/components/Shell";
import { EtiquetaOpme } from "@/components/EtiquetaOpme";
import { brl } from "@/lib/xeq";
import { cruzar, documentos, divergenciasCirurgia, impactoCirurgia, regras, type Documento, type Tipo } from "@/lib/cruzamento";

export const Route = createFileRoute("/_authenticated/cruzamento")({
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
  loader: ({ context }) => context.queryClient.ensureQueryData(cirurgiasQuery),
  errorComponent: ({ error }) => <p className="p-10 text-destructive">Não foi possível carregar as cirurgias: {error instanceof Error ? error.message : "erro"}</p>,
  component: Cruzamento,
});

function Cruzamento() {
  const { data: cirurgias } = useSuspenseQuery(cirurgiasQuery);
  const [sel, setSel] = useState(cirurgias[0]?.id ?? "");
  const [nova, setNova] = useState(false);
  const c = cirurgias.find((x) => x.id === sel) ?? cirurgias[0];
  if (!c || nova) return (
    <Shell title="Cruzamento de documentos" subtitle="Cadastre a cirurgia para cruzar os documentos.">
      <NovaCirurgia onCriada={(id) => { setSel(id); setNova(false); }} onCancelar={cirurgias.length ? () => setNova(false) : undefined} />
    </Shell>
  );
  const divs = divergenciasCirurgia(c);
  return (
    <Shell title="Cruzamento de documentos" subtitle="Primeira etapa da auditoria cirúrgica: os cinco documentos-chave precisam bater entre si.">
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <ul className="space-y-2">
          <li><Button className="w-full" variant="outline" onClick={() => setNova(true)}>+ Nova cirurgia</Button></li>
          {cirurgias.map((x) => (
            <li key={x.id}>
              <button onClick={() => setSel(x.id)}
                className={`w-full text-left rounded-lg border p-3 bg-card ${x.id === sel ? "border-primary ring-2 ring-primary/20" : "hover:border-foreground/20"}`}>
                <div className="flex justify-between text-xs text-muted-foreground"><span className="font-mono">{x.codigo}</span><span>{x.data}</span></div>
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
          <li><Button className="w-full" variant="outline" onClick={() => setNova(true)}>+ Nova cirurgia</Button></li>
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
                {c.registros.map((r) => r.etiqueta && <EtiquetaOpme key={r.id} registroId={r.id} descricao={r.descricao} registrada={r.etiqueta} ultima={r.ultimaConferencia} />)}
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
                          <td key={d} className="pr-3 text-right">
                            <Qtd r={r} doc={d} className={faltando.has(d) ? "text-destructive font-medium border-destructive/50" : r.esperado.includes(d) ? "" : "text-muted-foreground/60"} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <NovoItem cirurgiaId={c.id} />
            <p className="mt-3 text-xs text-muted-foreground">As quantidades são salvas ao sair do campo. Em vermelho: documento que deveria registrar o item e registra menos que os demais. Campo vazio = documento não registra o item.</p>
          </section>
        </div>
      </div>
    </Shell>
  );
}

function Qtd({ r, doc, className }: { r: RegistroSalvo; doc: Documento; className: string }) {
  const qc = useQueryClient();
  const atual = r.qtd[doc];
  const [v, setV] = useState(atual === undefined ? "" : String(atual));
  const m = useMutation({
    mutationFn: (n: number | null) => salvarQuantidade(r, doc, n),
    onSuccess: () => qc.invalidateQueries({ queryKey: cirurgiasQuery.queryKey }),
  });
  return (
    <input inputMode="numeric" aria-label={`${r.descricao} — ${doc}`} value={v}
      onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, ""))}
      onBlur={() => { const n = v === "" ? null : Number(v); if (n !== (atual ?? null)) m.mutate(n); }}
      className={`w-14 rounded border bg-transparent px-1.5 py-1 text-right font-mono ${m.isError ? "border-destructive" : ""} ${className}`} />
  );
}

const tipos = Object.keys(regras) as Tipo[];
const categorias = ["Medicamentos", "Materiais", "OPME", "Gases", "Fios"] as const;

function NovoItem({ cirurgiaId }: { cirurgiaId: string }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState({ descricao: "", tipo: "Medicação anestésica" as Tipo, categoria: "Medicamentos" as (typeof categorias)[number], preco: "", lote: "", serie: "", registro: "" });
  const m = useMutation({
    mutationFn: () => inserirRegistros(cirurgiaId, [{
      descricao: f.descricao, categoria: f.tipo === "OPME" ? "OPME" : f.categoria, precoUnit: Number(f.preco.replace(",", ".")) || 0,
      esperado: regras[f.tipo], qtd: {},
      ...(f.tipo === "OPME" ? { etiqueta: { lote: f.lote, serie: f.serie, registroAnvisa: f.registro } } : {}),
    }]),
    onSuccess: () => { qc.invalidateQueries({ queryKey: cirurgiasQuery.queryKey }); setAberto(false); setF({ ...f, descricao: "", preco: "", lote: "", serie: "", registro: "" }); },
  });
  if (!aberto) return <Button variant="outline" size="sm" className="mt-3" onClick={() => setAberto(true)}>+ Adicionar item</Button>;
  const sel = "h-9 rounded-md border bg-transparent px-2 text-sm";
  return (
    <form className="mt-3 grid gap-2 sm:grid-cols-2 rounded-md border p-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Input required placeholder="Descrição do item" aria-label="Descrição do item" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
      <select aria-label="Tipo de item" className={sel} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Tipo })}>
        {tipos.map((t) => <option key={t}>{t}</option>)}
      </select>
      {f.tipo !== "OPME" && (
        <select aria-label="Categoria" className={sel} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value as (typeof categorias)[number] })}>
          {categorias.filter((x) => x !== "OPME").map((t) => <option key={t}>{t}</option>)}
        </select>
      )}
      <Input placeholder="Preço unitário (R$)" aria-label="Preço unitário" inputMode="decimal" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} />
      {f.tipo === "OPME" && <>
        <Input required placeholder="Lote (registro OPME)" aria-label="Lote" value={f.lote} onChange={(e) => setF({ ...f, lote: e.target.value })} />
        <Input placeholder="Série" aria-label="Série" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })} />
        <Input placeholder="Registro ANVISA" aria-label="Registro ANVISA" value={f.registro} onChange={(e) => setF({ ...f, registro: e.target.value })} />
      </>}
      <p className="sm:col-span-2 text-xs text-muted-foreground">Documentos obrigatórios: {regras[f.tipo].join(" + ")}. Preencha as quantidades na tabela depois de salvar.</p>
      <div className="sm:col-span-2 flex gap-2">
        <Button type="submit" size="sm" disabled={m.isPending}>{m.isPending ? "Salvando…" : "Salvar item"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
        {m.isError && <span className="text-sm text-destructive self-center">Não foi possível salvar.</span>}
      </div>
    </form>
  );
}

function NovaCirurgia({ onCriada, onCancelar }: { onCriada: (id: string) => void; onCancelar?: (() => void) | undefined }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ codigo: "", paciente: "", convenio: "", procedimento: "", cirurgiao: "", anestesista: "", data: new Date().toISOString().slice(0, 10) });
  const m = useMutation({
    mutationFn: () => criarCirurgia(f),
    onSuccess: async (id) => { await qc.invalidateQueries({ queryKey: cirurgiasQuery.queryKey }); onCriada(id); },
  });
  const campos: [keyof typeof f, string][] = [["codigo", "Código / atendimento"], ["paciente", "Paciente"], ["convenio", "Convênio"], ["procedimento", "Procedimento"], ["cirurgiao", "Cirurgião"], ["anestesista", "Anestesista"]];
  return (
    <form className="max-w-xl rounded-lg border bg-card p-5 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      {campos.map(([k, l]) => (
        <label key={k} className="grid gap-1 text-sm">{l}<Input required={k === "codigo" || k === "paciente" || k === "procedimento"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
      ))}
      <label className="grid gap-1 text-sm">Data<Input type="date" required value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
      <div className="sm:col-span-2 flex gap-2">
        <Button type="submit" disabled={m.isPending}>{m.isPending ? "Salvando…" : "Salvar cirurgia"}</Button>
        {onCancelar && <Button type="button" variant="ghost" onClick={onCancelar}>Cancelar</Button>}
        {m.isError && <span className="text-sm text-destructive self-center">Não foi possível salvar.</span>}
      </div>
    </form>
  );
}
