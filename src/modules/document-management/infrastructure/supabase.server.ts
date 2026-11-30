import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { erro } from "@/modules/shared/erros";
import type { Armazenamento, RepositorioEnvios } from "../application/ports";

type Cliente = SupabaseClient<Database>;
const BUCKET = "contas-hospitalares";
const falhou = (op: string, e: unknown) => erro("FALHA_BANCO", undefined, new Error(`${op}: ${e instanceof Error ? e.message : JSON.stringify(e)}`));

/** Repositório com o cliente do próprio usuário: toda leitura e escrita passa pela RLS (fail-safe). */
export function repositorioEnviosSupabase(db: Cliente): RepositorioEnvios {
  return {
    async buscar(id) {
      const { data, error } = await db.from("contas_enviadas").select("id, status, updated_at").eq("id", id).maybeSingle();
      if (error) throw falhou("buscar", error);
      return data ? { id: data.id, status: data.status, atualizadoEm: new Date(data.updated_at) } : null;
    },
    async listarArquivos(id) {
      const { data, error } = await db.from("arquivos_conta").select("nome_arquivo, caminho_arquivo, tipo_mime").eq("conta_id", id).order("ordem");
      if (error) throw falhou("listarArquivos", error);
      return data.map((a) => ({ nome: a.nome_arquivo, caminho: a.caminho_arquivo, mime: a.tipo_mime }));
    },
    async registrar(contaId, arquivos) {
      const { error } = await db.rpc("registrar_envio_conta", { p_conta_id: contaId, p_arquivos: arquivos as unknown as Json });
      if (error) throw falhou("registrar", error);
    },
    async excluir(contaId) {
      const { error } = await db.from("contas_enviadas").delete().eq("id", contaId);
      if (error) throw falhou("excluir", error);
    },
    async reservarLeitura(id, agora, expiraAntes) {
      // Um único UPDATE condicional: atômico mesmo com duas abas clicando ao mesmo tempo.
      const { data, error } = await db.from("contas_enviadas")
        .update({ status: "processando", erro: null, updated_at: agora.toISOString() })
        .eq("id", id)
        .or(`status.neq.processando,updated_at.lt.${expiraAntes.toISOString()}`)
        .select("id");
      if (error) throw falhou("reservarLeitura", error);
      return data.length === 1;
    },
    async concluirLeitura(id, a, agora) {
      const { error } = await db.from("contas_enviadas").update({
        status: "concluida", numero_conta: a.numeroConta || null, paciente: a.paciente || null, convenio: a.convenio || null,
        procedimento: a.procedimento || null, total_cobrado: a.totalCobrado, analise: a as unknown as Json, erro: null, updated_at: agora.toISOString(),
      }).eq("id", id);
      if (error) throw falhou("concluirLeitura", error);
    },
    async registrarFalha(id, mensagem, agora) {
      const { error } = await db.from("contas_enviadas").update({ status: "erro", erro: mensagem, updated_at: agora.toISOString() }).eq("id", id);
      if (error) throw falhou("registrarFalha", error);
    },
    async salvarConferencia(id, c) {
      const { error } = await db.from("contas_enviadas").update({ auditoria_documental: c as unknown as Json }).eq("id", id);
      if (error) throw falhou("salvarConferencia", error);
    },
  };
}

export function armazenamentoSupabase(db: Cliente): Armazenamento {
  return {
    async baixarComoDataUrl(a) {
      const { data, error } = await db.storage.from(BUCKET).download(a.caminho);
      if (error || !data) throw new Error(`download ${a.caminho}: ${error?.message ?? "vazio"}`);
      return `data:${a.mime};base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}`;
    },
  };
}
