import { supabase } from "@/integrations/supabase/client";

export type Execucao = { id: string; status: string; erro: string | null; trace_id: string; created_at: string; concluida_em: string | null; revisado_em: string | null };

export async function ultimaExecucao(contaId: string): Promise<Execucao | null> {
  const { data, error } = await supabase.from("pipeline_execucoes").select("id, status, erro, trace_id, created_at, concluida_em, revisado_em")
    .eq("conta_id", contaId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Dirige a esteira pelo navegador: chama o worker do servidor (2 em paralelo) enquanto a execução estiver
 * em andamento. Fechar a página não perde nada: o estado está no banco e "Retomar" continua de onde parou.
 */
export async function dirigirExecucao(execucaoId: string, processar: (id: string) => Promise<{ parou: string }>, aoAvancar?: () => void) {
  const limite = Date.now() + 20 * 60_000;
  while (Date.now() < limite) {
    const { data } = await supabase.from("pipeline_execucoes").select("status").eq("id", execucaoId).maybeSingle();
    if (!data || data.status !== "em_andamento") return data?.status ?? "desconhecido";
    const r = await Promise.all([processar(execucaoId), processar(execucaoId)]);
    aoAvancar?.();
    if (r.every((x) => x.parou === "sem_tarefas")) await esperar(3000); // aguardando backoff de retry
  }
  return "em_andamento";
}
