import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, CircleDashed, LoaderCircle, RotateCcw, Skull, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cancelarPipeline, reprocessarPipeline, revisarPipeline } from "@/lib/pipeline.functions";
import { ultimaExecucao, type Execucao } from "@/lib/pipeline-cliente";
import { RevisaoAchados } from "@/components/RevisaoAchados";
import { ETAPAS, rotuloEtapa, type Etapa } from "@/modules/processing-pipeline/domain/pipeline";

type Tarefa = { etapa: string; ordem: number; parte: number; status: string; tentativas: number; max_tentativas: number; erro: string | null; erro_tipo: string | null };
type Evento = { id: number; evento: string; created_at: string; detalhe: unknown };

const rotuloExec: Record<string, string> = {
  em_andamento: "Em andamento", aguardando_revisao: "Aguardando revisão humana", revisada: "Revisada", falhou: "Parou com falha", cancelada: "Cancelada", substituida: "Substituída por reprocessamento",
};

function situacao(ts: Tarefa[]): "pendente" | "executando" | "concluida" | "falhou" | "morta" | "cancelada" | "nao_iniciada" {
  if (ts.length === 0) return "nao_iniciada";
  for (const s of ["morta", "executando", "falhou", "cancelada", "pendente"] as const) if (ts.some((t) => t.status === s)) return s;
  return "concluida";
}

const Icone = ({ s }: { s: ReturnType<typeof situacao> }) =>
  s === "concluida" ? <CheckCircle2 className="size-4 text-primary" /> :
  s === "executando" ? <LoaderCircle className="size-4 animate-spin text-primary" /> :
  s === "morta" ? <Skull className="size-4 text-destructive" /> :
  s === "falhou" ? <RotateCcw className="size-4 text-amber-600" /> :
  s === "cancelada" ? <XCircle className="size-4 text-muted-foreground" /> : <CircleDashed className="size-4 text-muted-foreground" />;

/** Painel da esteira: estado persistido de cada etapa, tentativas, dead-letter, cancelamento, reprocessamento seletivo e rastreio. */
export function PipelineConta({ contaId, versao, ocupado, aoMudar, aoRetomar }: { contaId: string; versao: number; ocupado: boolean; aoMudar: () => void; aoRetomar: () => void }) {
  const [exec, setExec] = useState<Execucao | null>(null);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [achados, setAchados] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const cancelar = useServerFn(cancelarPipeline);
  const reprocessar = useServerFn(reprocessarPipeline);
  const revisar = useServerFn(revisarPipeline);

  const carregar = useCallback(async () => {
    const e = await ultimaExecucao(contaId).catch(() => null);
    setExec(e);
    if (!e) return;
    const [t, ev, a] = await Promise.all([
      supabase.from("pipeline_tarefas").select("etapa, ordem, parte, status, tentativas, max_tentativas, erro, erro_tipo").eq("execucao_id", e.id).order("ordem").order("parte"),
      supabase.from("pipeline_eventos").select("id, evento, created_at, detalhe").eq("execucao_id", e.id).order("id", { ascending: false }).limit(8),
      supabase.from("achados_auditoria").select("id", { count: "exact", head: true }).eq("execucao_id", e.id),
    ]);
    setTarefas(t.data ?? []); setEventos(ev.data ?? []); setAchados(a.count ?? 0);
  }, [contaId]);

  useEffect(() => { void carregar(); }, [carregar, versao]);
  useEffect(() => {
    if (exec?.status !== "em_andamento") return;
    const i = setInterval(() => void carregar(), 3000);
    return () => clearInterval(i);
  }, [exec?.status, carregar]);

  async function acao(fn: () => Promise<unknown>) {
    setErro(null);
    try { await fn(); } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível concluir a ação."); }
    await carregar(); aoMudar();
  }

  if (!exec) return null;
  const parado = exec.status !== "em_andamento";

  return (
    <section className="mt-4 rounded-md border p-3" aria-label="Esteira de processamento">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Esteira de processamento</h4>
          <p className="mt-1 text-sm font-medium">{rotuloExec[exec.status] ?? exec.status}</p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title="Código de rastreio ponta a ponta">rastreio {exec.trace_id.slice(0, 8)}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          {exec.status === "em_andamento" && (
            <button type="button" onClick={() => void acao(() => cancelar({ data: { execucaoId: exec.id } }))} className="rounded-md border px-2 py-1 text-xs">Cancelar</button>
          )}
          {(exec.status === "falhou" || exec.status === "cancelada") && (
            <button type="button" disabled={ocupado} onClick={aoRetomar} className="rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50">Retomar de onde parou</button>
          )}
          {exec.status === "aguardando_revisao" && (
            <button type="button" onClick={() => void acao(() => revisar({ data: { execucaoId: exec.id } }))} className="rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">Marcar como revisada</button>
          )}
        </div>
      </div>

      <ol className="mt-3 space-y-1.5">
        {ETAPAS.map((def, ordem) => {
          const ts = tarefas.filter((t) => t.ordem === ordem);
          const s = situacao(ts);
          const tentativas = ts.reduce((n, t) => n + t.tentativas, 0);
          const falha = ts.find((t) => t.erro);
          return (
            <li key={def.etapa} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 text-xs">
              <Icone s={s} />
              <div className="min-w-0">
                <span className="font-medium">{rotuloEtapa[def.etapa as Etapa]}</span>
                {ts.length > 1 && <span className="text-muted-foreground"> · {ts.filter((t) => t.status === "concluida").length}/{ts.length} lotes</span>}
                {tentativas > ts.length && <span className="text-muted-foreground"> · {tentativas} tentativas</span>}
                {falha && s !== "concluida" && <div className="mt-0.5 break-words text-destructive">{falha.erro_tipo === "permanente" ? "Falha permanente: " : falha.erro_tipo === "timeout" ? "Tempo esgotado: " : ""}{falha.erro}</div>}
              </div>
              {parado && ts.length > 0 && (
                <button type="button" disabled={ocupado} onClick={() => void acao(async () => { await reprocessar({ data: { execucaoId: exec.id, ordem, somenteFalhas: false } }); aoRetomar(); })}
                  className="shrink-0 text-xs underline disabled:opacity-50" aria-label={`Reprocessar ${rotuloEtapa[def.etapa as Etapa]}`}>Reprocessar</button>
              )}
            </li>
          );
        })}
        <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 text-xs">
          <Icone s={exec.status === "revisada" ? "concluida" : exec.status === "aguardando_revisao" ? "pendente" : "nao_iniciada"} />
          <span className="font-medium">Revisão humana {exec.status === "aguardando_revisao" && <span className="font-normal text-muted-foreground">· {achados} achado(s) para revisar</span>}</span>
        </li>
      </ol>
      {erro && <p className="mt-2 text-xs text-destructive" role="alert">{erro}</p>}
      {(exec.status === "aguardando_revisao" || exec.status === "revisada") && <RevisaoAchados execucaoId={exec.id} editavel versao={versao} />}
      {eventos.length > 0 && (
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Últimos eventos</summary>
          <ul className="mt-1 space-y-0.5 font-mono text-[11px]">
            {eventos.map((e) => <li key={e.id}>{new Date(e.created_at).toLocaleTimeString("pt-BR")} {e.evento} {JSON.stringify(e.detalhe)}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
