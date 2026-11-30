import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { erro } from "@/modules/shared/erros";
import { compararExecucoes, type ExecucaoComparavel } from "../domain/comparacao";
import { verificarCadeia, type RegistroLivro } from "../domain/cadeia";

/** Audit Evidence & Traceability: leitura da cadeia de proveniência. Service role, sempre filtrado pelo usuário da sessão. */
type Cliente = SupabaseClient<Database>;
const falhou = (op: string, e: { message?: string; code?: string } | null) =>
  e?.code === "P0002" ? erro("NAO_ENCONTRADO") : e?.code === "55P03" ? erro("VALIDACAO", "A execução precisa estar em revisão para registrar decisões.")
    : erro("FALHA_BANCO", undefined, new Error(`${op}: ${e?.message}`));

async function ultimaDecisao(admin: Cliente, achadoIds: string[]) {
  if (!achadoIds.length) return new Map<string, { decisao: string; valor_final: number | null }>();
  const { data, error } = await admin.from("decisoes_achados").select("achado_id, decisao, valor_final, created_at").in("achado_id", achadoIds).order("created_at", { ascending: false });
  if (error) throw falhou("decisoes", error);
  const m = new Map<string, { decisao: string; valor_final: number | null }>();
  for (const d of data) if (!m.has(d.achado_id)) m.set(d.achado_id, { decisao: d.decisao, valor_final: d.valor_final });
  return m;
}

/** Responde: por que o achado existe, qual documento o sustenta, qual regra/versão e modelo, o que o auditor decidiu. */
export async function explicarAchado(admin: Cliente, usuarioId: string, achadoId: string) {
  const { data: a, error } = await admin.from("achados_auditoria").select("*").eq("id", achadoId).eq("user_id", usuarioId).maybeSingle();
  if (error) throw falhou("achado", error);
  if (!a) throw erro("NAO_ENCONTRADO", "Achado não encontrado.");
  const [exec, arquivos, decisoes, livro] = await Promise.all([
    admin.from("pipeline_execucoes").select("id, status, modelo, versao_prompt, versao_regras, created_at, concluida_em, revisado_em, reprocessa_execucao_id")
      .eq("id", a.execucao_id).eq("user_id", usuarioId).single(),
    admin.from("arquivos_conta").select("id, ordem, nome_arquivo, sha256, tamanho_bytes, tipo_mime").eq("conta_id", a.conta_id).eq("user_id", usuarioId).order("ordem"),
    admin.from("decisoes_achados").select("id, decisao, valor_final, justificativa, revisor, substitui_id, created_at").eq("achado_id", achadoId).order("created_at"),
    admin.from("livro_auditoria").select("seq, tipo, entidade_id, created_at, hash").eq("user_id", usuarioId).eq("execucao_id", a.execucao_id).order("seq"),
  ]);
  for (const r of [exec, arquivos, decisoes, livro]) if (r.error) throw falhou("explicar", r.error);
  type Ev = { arquivo: number | null; pagina: number | null; trecho: string; documento?: string };
  const prov = (a.proveniencia ?? {}) as { documentos?: { ordem: number; sha256: string }[]; evidencias?: Ev[]; entradas?: unknown };
  const docs = (prov.documentos ?? []).map((d) => {
    const f = arquivos.data!.find((x) => x.ordem === d.ordem);
    return { ordem: d.ordem, nome: f?.nome_arquivo ?? null, sha256: d.sha256, versaoConfere: !!f && f.sha256 === d.sha256 };
  });
  const decididos = new Set((decisoes.data ?? []).map((d) => d.id));
  return {
    achado: { id: a.id, chave: a.chave, etapa: a.etapa, titulo: a.titulo, detalhe: a.detalhe, gravidade: a.gravidade, valor: a.valor, criadoEm: a.created_at },
    porque: { regra: a.regra, versaoRegras: a.versao_regras, entradasJson: prov.entradas === undefined ? null : JSON.stringify(prov.entradas) },
    modelo: { modelo: a.modelo, versaoPrompt: a.versao_prompt },
    documentos: docs,
    evidencias: (prov.evidencias ?? []).map((e) => ({ arquivo: e.arquivo, pagina: e.pagina, trecho: e.trecho, documento: e.documento ?? null })),
    execucao: exec.data,
    decisoes: decisoes.data ?? [],
    decisaoFinal: decisoes.data?.at(-1) ?? null,
    livro: (livro.data ?? []).filter((l) => l.entidade_id === a.id || decididos.has(l.entidade_id ?? "") || ["execucao_iniciada", "execucao_reprocessada", "resultado_conciliacao", "revisao_final"].includes(l.tipo)),
  };
}

async function comparavel(admin: Cliente, usuarioId: string, execId: string): Promise<ExecucaoComparavel> {
  const { data: e, error } = await admin.from("pipeline_execucoes").select("id, conta_id, modelo, versao_prompt, versao_regras").eq("id", execId).eq("user_id", usuarioId).maybeSingle();
  if (error) throw falhou("execucao", error);
  if (!e) throw erro("NAO_ENCONTRADO", "Execução não encontrada.");
  const [ach, ini] = await Promise.all([
    admin.from("achados_auditoria").select("id, chave, regra, gravidade, titulo, detalhe, valor").eq("execucao_id", execId).eq("user_id", usuarioId),
    admin.from("livro_auditoria").select("carga").eq("user_id", usuarioId).eq("execucao_id", execId).in("tipo", ["execucao_iniciada"]).maybeSingle(),
  ]);
  if (ach.error) throw falhou("achados", ach.error);
  const dec = await ultimaDecisao(admin, ach.data.map((x) => x.id));
  const arquivos = ((ini.data?.carga as { arquivos?: { ordem: number; sha256: string | null }[] } | null)?.arquivos) ?? [];
  return {
    id: e.id, modelo: e.modelo, versaoPrompt: e.versao_prompt, versaoRegras: e.versao_regras, documentos: arquivos,
    achados: ach.data.map((x) => ({ chave: x.chave, regra: x.regra, gravidade: x.gravidade, titulo: x.titulo, detalhe: x.detalhe, valor: x.valor,
      decisao: dec.get(x.id)?.decisao ?? null, valorFinal: dec.get(x.id)?.valor_final ?? null })),
  };
}

export async function compararExecucoesDb(admin: Cliente, usuarioId: string, antes: string, depois: string) {
  const [a, b] = await Promise.all([comparavel(admin, usuarioId, antes), comparavel(admin, usuarioId, depois)]);
  return compararExecucoes(a, b);
}

export async function decidirAchado(admin: Cliente, usuarioId: string, achadoId: string, decisao: "confirmado" | "rejeitado" | "ajustado", valor: number | null, justificativa: string) {
  const { data, error } = await admin.rpc("decidir_achado", { p_user: usuarioId, p_achado: achadoId, p_decisao: decisao, p_valor: valor as number, p_justificativa: justificativa });
  if (error) throw falhou("decidir", error);
  return { decisaoId: data as string };
}

/** Verificação dupla: no banco (livro_verificar) e, independente, recomputando os hashes aqui. */
export async function verificarLivro(admin: Cliente, usuarioId: string) {
  const { data: banco, error } = await admin.rpc("livro_verificar", { p_user: usuarioId });
  if (error) throw falhou("verificar", error);
  const { data: rows, error: e2 } = await admin.from("livro_auditoria")
    .select("seq, user_id, tipo, entidade_id, created_at, hash_anterior, hash, carga_texto:carga::text").eq("user_id", usuarioId).order("seq").limit(10000);
  if (e2) throw falhou("livro", e2);
  const app = await verificarCadeia(rows as unknown as RegistroLivro[]);
  return { banco: banco as Json, aplicacao: app };
}
