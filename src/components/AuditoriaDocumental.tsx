import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lerDocumentosConta } from "@/lib/contas.functions";
import type { TipoDocumento } from "@/lib/auditoria-documental";
import type { ConferenciaDocumental } from "@/modules/document-management/application/ports";
import { brl } from "@/lib/xeq";

const corSituacao: Record<string, string> = {
  "Cobrado": "text-primary", "Cobrado a menos": "text-destructive font-medium", "Não cobrado": "text-destructive font-medium",
  "Cobrado a mais": "text-destructive font-medium", "Conta não enviada": "text-muted-foreground",
};

export function AuditoriaDocumental({ contaId, salva, onAtualizada }: { contaId: string; salva: unknown; onAtualizada: () => Promise<void> | void }) {
  const ler = useServerFn(lerDocumentosConta);
  const m = useMutation({ mutationFn: () => ler({ data: { id: contaId } }), onSuccess: () => onAtualizada() });
  // O resultado é calculado e versionado no servidor; a tela só exibe.
  const gravada = salva as Partial<ConferenciaDocumental> | null;
  const s = gravada?.resultado && gravada.em ? (gravada as ConferenciaDocumental) : null;
  const conf = m.data ?? s;
  const r = conf?.resultado ?? null;
  const leitura = conf?.leitura;
  const docsComItens = r ? (Object.keys(Object.assign({}, ...r.itens.map((i) => i.qtd))) as TipoDocumento[]) : [];
  return (
    <div className="mt-5 rounded-md border p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
        <div className="min-w-0">
          <h4 className="font-medium text-sm">Conferência dos documentos</h4>
          <p className="text-xs text-muted-foreground">Identifica cada folha, confere se batem entre si, aponta o que faltou descrever e lista o que precisa ser lançado na conta.</p>
          {conf && <p className="text-xs text-muted-foreground">Conferência salva em {new Date(conf.em).toLocaleString("pt-BR")} · regras {conf.versaoRegras}</p>}
        </div>
        <button type="button" onClick={() => m.mutate()} disabled={m.isPending}
          className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
          {m.isPending ? "Conferindo…" : r ? "Conferir de novo" : "Conferir documentos"}
        </button>
      </div>
      {m.isError && <p className="mt-2 text-sm text-destructive">{m.error.message}</p>}
      {r && leitura && (
        <div className="mt-4 space-y-4">
          <div className="text-xs">
            <span className="text-muted-foreground">Documentos identificados: </span>{r.documentosEnviados.join(" · ") || "nenhum"}
            {r.documentosAusentes.length > 0 && <div className="text-muted-foreground mt-1">Não enviados (necessários para conferir tudo): {r.documentosAusentes.join(", ")}</div>}
          </div>
          <div>
            <h5 className="text-sm font-medium mb-2">🚩 Falhas encontradas · {r.falhas.length}</h5>
            {r.falhas.length === 0 ? <p className="text-sm text-primary">Os documentos batem entre si e com a conta.</p> : (
              <ul className="space-y-1.5">
                {r.falhas.map((f, i) => (
                  <li key={i} className={`rounded-md border p-2 text-sm ${f.gravidade === "alta" ? "border-destructive/30 bg-destructive/5" : "bg-muted/40"}`}>
                    <span className="font-medium">{f.item}</span> — {f.mensagem}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h5 className="text-sm font-medium mb-1">O que precisa estar lançado na conta</h5>
            {r.totalALancar > 0 && <p className="text-sm text-destructive mb-2">A lançar: <span className="font-mono">{brl(r.totalALancar)}</span> (itens com preço conhecido)</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr><th className="py-2 pr-3">Item</th>{docsComItens.map((d) => <th key={d} className="pr-3 text-right">{d}</th>)}<th className="pr-3 text-right">Lançar</th><th className="pr-3">Situação</th><th className="text-right">Valor</th></tr>
                </thead>
                <tbody>
                  {r.itens.map((i) => (
                    <tr key={i.item} className="border-t">
                      <td className="py-2 pr-3">{i.item}<div className="text-xs text-muted-foreground">{i.tipoItem}{i.etiqueta && ` · lote ${i.etiqueta.lote || "—"}`}</div></td>
                      {docsComItens.map((d) => <td key={d} className="pr-3 text-right font-mono">{i.qtd[d] ?? "—"}</td>)}
                      <td className="pr-3 text-right font-mono font-medium">{i.aCobrar}</td>
                      <td className={`pr-3 ${corSituacao[i.situacao]}`}>{i.situacao}</td>
                      <td className="text-right font-mono">{i.impacto === null ? "—" : brl(i.impacto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">"Lançar" é a quantidade que os documentos clínicos sustentam (medicação da enfermaria: só horários checados com carimbo). Valor positivo = deixou de ser cobrado; negativo = risco de glosa. Revise com os documentos originais.</p>
          </div>
        </div>
      )}
    </div>
  );
}
