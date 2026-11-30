import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { compararExecucoes, decidirAchado, explicarAchado, verificarLivroAuditoria } from "@/lib/proveniencia.functions";

type Achado = { id: string; titulo: string; detalhe: string; gravidade: string; regra: string; valor: number | null };
type Decisao = { achado_id: string; decisao: string; valor_final: number | null; justificativa: string; created_at: string };
type Explicacao = Awaited<ReturnType<typeof explicarAchado>>;
type Diferenca = Awaited<ReturnType<typeof compararExecucoes>>;

const rotuloDecisao: Record<string, string> = { confirmado: "Confirmado", rejeitado: "Rejeitado", ajustado: "Ajustado" };

/** Revisão por achado com trilha: por que foi gerado, de qual documento, regra, modelo e o que o auditor decidiu. */
export function RevisaoAchados({ execucaoId, editavel, versao }: { execucaoId: string; editavel: boolean; versao: number }) {
  const [achados, setAchados] = useState<Achado[]>([]);
  const [decisoes, setDecisoes] = useState<Decisao[]>([]);
  const [anterior, setAnterior] = useState<string | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [explic, setExplic] = useState<Explicacao | null>(null);
  const [dif, setDif] = useState<Diferenca | null>(null);
  const [integridade, setIntegridade] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const explicar = useServerFn(explicarAchado);
  const decidir = useServerFn(decidirAchado);
  const comparar = useServerFn(compararExecucoes);
  const verificar = useServerFn(verificarLivroAuditoria);

  const carregar = useCallback(async () => {
    const [a, d, e] = await Promise.all([
      supabase.from("achados_auditoria").select("id, titulo, detalhe, gravidade, regra, valor").eq("execucao_id", execucaoId).order("created_at"),
      supabase.from("decisoes_achados").select("achado_id, decisao, valor_final, justificativa, created_at").eq("execucao_id", execucaoId).order("created_at", { ascending: false }),
      supabase.from("pipeline_execucoes").select("reprocessa_execucao_id").eq("id", execucaoId).maybeSingle(),
    ]);
    setAchados(a.data ?? []); setDecisoes(d.data ?? []); setAnterior(e.data?.reprocessa_execucao_id ?? null);
  }, [execucaoId]);
  useEffect(() => { void carregar(); }, [carregar, versao]);

  const ultima = (id: string) => decisoes.find((d) => d.achado_id === id);

  async function abrir(id: string) {
    if (aberto === id) { setAberto(null); return; }
    setAberto(id); setExplic(null); setErro(null);
    try { setExplic(await explicar({ data: { achadoId: id } })); } catch (e) { setErro(e instanceof Error ? e.message : "Falha ao carregar a trilha."); }
  }

  async function registrar(form: HTMLFormElement, achadoId: string) {
    const f = new FormData(form);
    const decisao = String(f.get("decisao")) as "confirmado" | "rejeitado" | "ajustado";
    const v = String(f.get("valor") ?? "").replace(",", ".");
    setErro(null);
    try {
      await decidir({ data: { achadoId, decisao, valorFinal: v ? Number(v) : null, justificativa: String(f.get("justificativa") ?? "") } });
      form.reset(); await carregar(); setExplic(await explicar({ data: { achadoId } }));
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível registrar a decisão."); }
  }

  return (
    <div className="mt-3 border-t pt-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h5 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Achados e decisões ({achados.length})</h5>
        <div className="flex shrink-0 gap-2">
          {anterior && <button type="button" className="text-xs underline" onClick={async () => { try { setDif(await comparar({ data: { antes: anterior, depois: execucaoId } })); } catch (e) { setErro(e instanceof Error ? e.message : "Falha ao comparar."); } }}>Comparar com a execução anterior</button>}
          <button type="button" className="text-xs underline" onClick={async () => {
            try { const r = await verificar(); setIntegridade(r.aplicacao.ok ? `Histórico íntegro: ${r.aplicacao.total} registros encadeados.` : `Alteração detectada no registro ${r.aplicacao.seq}: ${r.aplicacao.motivo}.`); }
            catch (e) { setErro(e instanceof Error ? e.message : "Falha ao verificar."); }
          }}>Verificar integridade do histórico</button>
        </div>
      </div>
      {integridade && <p className="mt-1 text-xs" role="status">{integridade}</p>}
      {dif && (
        <div className="mt-2 rounded border p-2 text-xs">
          <p className="font-medium">O que mudou desde a execução anterior</p>
          {dif.versoes.map((v) => <p key={v.campo}>{v.campo}: {v.antes} → {v.depois}</p>)}
          {dif.documentos.length > 0 && <p>{dif.documentos.length} documento(s) com outra versão</p>}
          <p>{dif.novos.length} novo(s) · {dif.resolvidos.length} deixaram de aparecer · {dif.alterados.length} alterado(s) · {dif.iguais} igual(is)</p>
          {dif.novos.map((x) => <p key={x.chave} className="text-primary">+ {x.titulo}: {x.detalhe}</p>)}
          {dif.resolvidos.map((x) => <p key={x.chave} className="text-muted-foreground line-through">− {x.titulo}: {x.detalhe}</p>)}
        </div>
      )}
      <ul className="mt-2 space-y-1.5">
        {achados.map((a) => {
          const d = ultima(a.id);
          return (
            <li key={a.id} className="rounded border p-2 text-xs">
              <button type="button" onClick={() => void abrir(a.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 text-left">
                <span className="min-w-0"><span className="font-medium">{a.titulo}</span> <span className="text-muted-foreground">— {a.detalhe}</span></span>
                <span className="shrink-0">{d ? rotuloDecisao[d.decisao] : "Sem decisão"}</span>
              </button>
              {aberto === a.id && (
                <div className="mt-2 space-y-1 border-t pt-2">
                  {!explic ? <p className="text-muted-foreground">Carregando trilha…</p> : (
                    <>
                      <p><span className="text-muted-foreground">Por quê:</span> regra <code>{explic.porque.regra}</code> · regras {explic.porque.versaoRegras ?? "—"}</p>
                      <p><span className="text-muted-foreground">Modelo:</span> {explic.modelo.modelo ?? "—"} · prompt {explic.modelo.versaoPrompt ?? "—"}</p>
                      <p><span className="text-muted-foreground">Documentos:</span> {explic.documentos.length === 0 ? "sem documento vinculado" : explic.documentos.map((x) =>
                        `arquivo ${x.ordem}${x.nome ? ` (${x.nome})` : ""} · versão ${x.sha256.slice(0, 10)}${x.versaoConfere ? "" : " · VERSÃO DIFERENTE DA ATUAL"}`).join("; ")}</p>
                      {explic.evidencias.map((e, i) =>
                        <p key={i} className="break-words"><span className="text-muted-foreground">Trecho{e.documento ? ` (${e.documento})` : ""}, arquivo {e.arquivo ?? "?"}{e.pagina ? `, pág. ${e.pagina}` : ""}:</span> “{e.trecho}”</p>)}
                      {explic.decisoes.length > 0 && (
                        <div><span className="text-muted-foreground">Histórico de decisões:</span>
                          <ul className="ml-3 list-disc">{explic.decisoes.map((x) => <li key={x.id}>{new Date(x.created_at).toLocaleString("pt-BR")} — {rotuloDecisao[x.decisao]}{x.valor_final !== null ? ` (R$ ${x.valor_final})` : ""}: {x.justificativa}</li>)}</ul>
                        </div>
                      )}
                    </>
                  )}
                  {editavel && (
                    <form className="mt-2 grid gap-1.5 sm:grid-cols-[auto_8rem_minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); void registrar(e.currentTarget, a.id); }}>
                      <select name="decisao" aria-label="Decisão" className="rounded border px-1 py-1" defaultValue="confirmado">
                        <option value="confirmado">Confirmar</option><option value="rejeitado">Rejeitar</option><option value="ajustado">Ajustar valor</option>
                      </select>
                      <input name="valor" inputMode="decimal" placeholder="Valor (se ajustar)" aria-label="Valor ajustado" className="rounded border px-1 py-1" />
                      <input name="justificativa" required minLength={3} maxLength={2000} placeholder="Justificativa" aria-label="Justificativa" className="rounded border px-1 py-1" />
                      <button type="submit" className="rounded bg-primary px-2 py-1 font-medium text-primary-foreground">Registrar decisão</button>
                    </form>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {erro && <p className="mt-2 text-xs text-destructive" role="alert">{erro}</p>}
    </div>
  );
}
