import { normalizarNome, type TabelaPrecos } from "@/lib/auditoria-documental";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { erro } from "@/modules/shared/erros";
import type { Etapa } from "../domain/pipeline";
import type { FilaPipeline, FonteArquivos } from "../application/ports";

type Cliente = SupabaseClient<Database>;
const BUCKET = "contas-hospitalares";
const falhou = (op: string, e: { message?: string; code?: string } | null) =>
  e?.code === "55P03" ? erro("EM_PROCESSAMENTO") : e?.code === "P0002" ? erro("NAO_ENCONTRADO") : erro("FALHA_BANCO", undefined, new Error(`${op}: ${e?.message}`));
const json = (x: unknown) => x as Json;

/**
 * Fila sobre o Postgres (service role). Toda função recebe o usuário e confere o dono no banco:
 * o acesso privilegiado nunca dispensa a autorização.
 */
export function filaSupabase(admin: Cliente, usuarioId: string): FilaPipeline {
  return {
    async iniciar(contaId, chave, v, tarefas) {
      const { data, error } = await admin.rpc("pipeline_iniciar", {
        p_user: usuarioId, p_conta: contaId, p_chave: chave, p_modelo: v.modelo, p_versao_prompt: v.prompt, p_versao_regras: v.regras, p_tarefas: json(tarefas),
      });
      if (error) throw falhou("iniciar", error);
      const r = data as { execucao_id: string; nova: boolean };
      return { execucaoId: r.execucao_id, nova: r.nova };
    },
    async reivindicar(execucaoId) {
      const { data, error } = await admin.rpc("pipeline_reivindicar", { p_user: usuarioId, p_exec: execucaoId });
      if (error) throw falhou("reivindicar", error);
      const t = data?.[0];
      return t ? { id: t.id, execucaoId: t.execucao_id, etapa: t.etapa as Etapa, parte: t.parte, tentativas: t.tentativas, maxTentativas: t.max_tentativas, leaseToken: t.lease_token! } : null;
    },
    async concluir(t, resultado, proximas, achados, efeito) {
      const { data, error } = await admin.rpc("pipeline_concluir", {
        p_user: usuarioId, p_tarefa: t.id, p_token: t.leaseToken, p_resultado: json(resultado), p_proximas: json(proximas),
        p_achados: json(achados), p_efeito_conta: efeito ? json(efeito) : (null as unknown as Json),
      });
      if (error) throw falhou("concluir", error);
      return data as "ok" | "obsoleta" | "cancelada";
    },
    async falhar(t, mensagem, tipo, atrasoMs) {
      const { data, error } = await admin.rpc("pipeline_falhar", { p_user: usuarioId, p_tarefa: t.id, p_token: t.leaseToken, p_erro: mensagem, p_tipo: tipo, p_atraso_ms: atrasoMs });
      if (error) throw falhou("falhar", error);
      return data as "retry" | "morta" | "obsoleta";
    },
    async resultados(execucaoId) {
      const { data, error } = await admin.from("pipeline_tarefas").select("etapa, parte, resultado")
        .eq("execucao_id", execucaoId).eq("user_id", usuarioId).eq("status", "concluida");
      if (error) throw falhou("resultados", error);
      return data.map((r) => ({ etapa: r.etapa as Etapa, parte: r.parte, resultado: r.resultado }));
    },
    async contaDaExecucao(execucaoId) {
      const { data, error } = await admin.from("pipeline_execucoes").select("conta_id").eq("id", execucaoId).eq("user_id", usuarioId).maybeSingle();
      if (error) throw falhou("conta", error);
      if (!data) throw erro("NAO_ENCONTRADO", "Processamento não encontrado.");
      return data.conta_id;
    },
  };
}

export function arquivosSupabase(admin: Cliente, usuarioId: string): FonteArquivos {
  return {
    async listar(contaId) {
      const { data, error } = await admin.from("arquivos_conta").select("ordem, nome_arquivo, caminho_arquivo, tipo_mime, tamanho_bytes")
        .eq("conta_id", contaId).eq("user_id", usuarioId).order("ordem");
      if (error) throw falhou("listarArquivos", error);
      return data.map((a) => ({ ordem: a.ordem, nome: a.nome_arquivo, caminho: a.caminho_arquivo, mime: a.tipo_mime, tamanho: a.tamanho_bytes }));
    },
    async baixar(a) {
      if (!a.caminho.startsWith(`${usuarioId}/`)) throw erro("NAO_ENCONTRADO");
      const { data, error } = await admin.storage.from(BUCKET).download(a.caminho);
      if (error || !data) throw new Error(`download ${a.caminho}: ${error?.message ?? "vazio"}`);
      return new Uint8Array(await data.arrayBuffer());
    },
    async gravarHash(contaId, ordem, sha256) {
      const { error } = await admin.from("arquivos_conta").update({ sha256 }).eq("conta_id", contaId).eq("user_id", usuarioId).eq("ordem", ordem);
      if (error) throw falhou("gravarHash", error);
    },
  };
}

/** Tabela de preços a partir das contas concluídas do dono: o preço impresso mais recente de cada item. */
export function precosSupabase(admin: Cliente, usuarioId: string) {
  return async (excetoContaId: string): Promise<TabelaPrecos> => {
    const { data, error } = await admin.from("contas_enviadas").select("id, analise")
      .eq("user_id", usuarioId).eq("status", "concluida").neq("id", excetoContaId).not("analise", "is", null)
      .order("created_at", { ascending: true });
    if (error) throw falhou("precosReferencia", error);
    const tabela: Record<string, number> = {};
    for (const c of data) {
      const itens = (c.analise as { itens?: { descricao?: string; valorUnitario?: number | null }[] } | null)?.itens ?? [];
      for (const i of itens) if (i.descricao && typeof i.valorUnitario === "number" && i.valorUnitario > 0) tabela[normalizarNome(i.descricao)] = i.valorUnitario;
    }
    return tabela;
  };
}

export async function sha256Hex(b: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new Uint8Array(b));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function cancelarExecucao(admin: Cliente, usuarioId: string, execucaoId: string) {
  const { data, error } = await admin.rpc("pipeline_cancelar", { p_user: usuarioId, p_exec: execucaoId });
  if (error) throw falhou("cancelar", error);
  return data as boolean;
}
export async function reprocessarExecucao(admin: Cliente, usuarioId: string, execucaoId: string, ordem: number, somenteFalhas: boolean) {
  const { data, error } = await admin.rpc("pipeline_reprocessar", { p_user: usuarioId, p_exec: execucaoId, p_ordem: ordem, p_somente_falhas: somenteFalhas });
  if (error) throw falhou("reprocessar", error);
  return { execucaoId: data as string };
}
export async function revisarExecucao(admin: Cliente, usuarioId: string, execucaoId: string) {
  const { data, error } = await admin.rpc("pipeline_revisar", { p_user: usuarioId, p_exec: execucaoId });
  if (error) throw falhou("revisar", error);
  return data as boolean;
}
