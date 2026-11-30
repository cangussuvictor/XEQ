import { erroConteudo } from "@/modules/shared/assinatura-arquivo";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { erro } from "@/modules/shared/erros";
import { arredondarCentavos } from "@/modules/shared/dinheiro";
import type { Armazenamento, RepositorioEnvios } from "../application/ports";

type Cliente = SupabaseClient<Database>;
const BUCKET = "contas-hospitalares";
const falhou = (op: string, e: unknown) => erro("FALHA_BANCO", undefined, new Error(`${op}: ${e instanceof Error ? e.message : JSON.stringify(e)}`));

/**
 * Leituras, registro e exclusão usam o cliente do próprio usuário (RLS).
 * O estado da conta (status, análise, conferência) só é gravável pelo service role — o navegador
 * não tem UPDATE na tabela — e toda escrita privilegiada filtra explicitamente por id + dono.
 */
export function repositorioEnviosSupabase(db: Cliente, admin: Cliente, usuarioId: string): RepositorioEnvios {
  const doDono = () => admin.from("contas_enviadas");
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
    async reservarLeitura(id, _agora, expiraAntes) {
      // Um único UPDATE condicional: atômico mesmo com duas abas. O token (fencing) impede que uma
      // leitura expirada e retomada depois grave por cima da leitura nova.
      const token = crypto.randomUUID();
      const { data, error } = await doDono()
        .update({ status: "processando", erro: null, reserva_leitura: token })
        .eq("id", id).eq("user_id", usuarioId)
        .or(`status.neq.processando,updated_at.lt.${expiraAntes.toISOString()}`)
        .select("id");
      if (error) throw falhou("reservarLeitura", error);
      return data.length === 1 ? token : null;
    },
    async concluirLeitura(id, token, a) {
      const { data, error } = await doDono().update({
        status: "concluida", numero_conta: a.numeroConta || null, paciente: a.paciente || null, convenio: a.convenio || null,
        procedimento: a.procedimento || null, total_cobrado: a.totalCobrado === null ? null : arredondarCentavos(a.totalCobrado), analise: a as unknown as Json, erro: null, reserva_leitura: null,
      }).eq("id", id).eq("user_id", usuarioId).eq("status", "processando").eq("reserva_leitura", token).select("id");
      if (error) throw falhou("concluirLeitura", error);
      if (data.length !== 1) throw erro("EM_PROCESSAMENTO");
    },
    async registrarFalha(id, token, mensagem) {
      const { error } = await doDono().update({ status: "erro", erro: mensagem, reserva_leitura: null })
        .eq("id", id).eq("user_id", usuarioId).eq("reserva_leitura", token);
      if (error) throw falhou("registrarFalha", error);
    },
    async salvarConferencia(id, c) {
      const { data, error } = await doDono().update({ auditoria_documental: c as unknown as Json })
        .eq("id", id).eq("user_id", usuarioId).select("id");
      if (error) throw falhou("salvarConferencia", error);
      if (data.length !== 1) throw erro("NAO_ENCONTRADO");
    },
  };
}

export function armazenamentoSupabase(db: Cliente): Armazenamento {
  return {
    async baixarComoDataUrl(a) {
      const { data, error } = await db.storage.from(BUCKET).download(a.caminho);
      if (error || !data) throw new Error(`download ${a.caminho}: ${error?.message ?? "vazio"}`);
      const bytes = new Uint8Array(await data.arrayBuffer());
      const invalido = erroConteudo(bytes, a.mime);
      if (invalido) throw erro("VALIDACAO", `Arquivo ${a.nome} recusado: ${invalido}.`);
      return `data:${a.mime};base64,${Buffer.from(bytes).toString("base64")}`;
    },
  };
}
