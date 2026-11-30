import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { executarNaFronteira } from "@/modules/shared/fronteira";
import { iniciarProcessamento, processarExecucao, type DependenciasPipeline } from "@/modules/processing-pipeline/application/processar";
import { arquivosSupabase, precosSupabase, cancelarExecucao, filaSupabase, reprocessarExecucao, revisarExecucao, sha256Hex } from "@/modules/processing-pipeline/infrastructure/supabase.server";
import { analiseSchema, leituraSchema, criarLeitorGateway } from "@/modules/ai-processing/infrastructure/gateway.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { registrarChamadaSupabase } from "@/modules/ai-processing/infrastructure/telemetria.server";
import type { AnaliseConta } from "@/lib/upload-conta";
import type { LeituraDocumental } from "@/lib/auditoria-documental";
import { ETAPAS } from "@/modules/processing-pipeline/domain/pipeline";

/** Fronteiras da esteira: autenticam, validam o DTO e delegam. O dono é sempre o usuário da sessão. */
const deps = (userId: string): DependenciasPipeline => ({
  fila: filaSupabase(supabaseAdmin, userId), arquivos: arquivosSupabase(supabaseAdmin, userId), precosReferencia: precosSupabase(supabaseAdmin, userId), ia: criarLeitorGateway(registrarChamadaSupabase(supabaseAdmin, userId)),
  validarAnalise: (x) => analiseSchema.parse(x) as AnaliseConta, validarLeitura: (x) => leituraSchema.parse(x) as LeituraDocumental,
  sha256: sha256Hex, agora: () => Date.now(),
  log: (e) => console.info(JSON.stringify({ ...e, usuario: userId })),
});
/** Orçamento por chamada: não inicia tarefa nova depois disso; o cliente chama de novo. */
const ORCAMENTO_MS = 40_000;

export const iniciarPipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ contaId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("pipeline.iniciar", { contaId: data.contaId, usuario: context.userId },
    () => iniciarProcessamento(deps(context.userId), data.contaId)));

export const processarPipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ execucaoId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("pipeline.processar", { execucaoId: data.execucaoId, usuario: context.userId },
    () => processarExecucao(deps(context.userId), data.execucaoId, ORCAMENTO_MS)));

export const cancelarPipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ execucaoId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("pipeline.cancelar", { execucaoId: data.execucaoId },
    () => cancelarExecucao(supabaseAdmin, context.userId, data.execucaoId)));

export const reprocessarPipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ execucaoId: z.string().uuid(), ordem: z.number().int().min(0).max(ETAPAS.length - 1), somenteFalhas: z.boolean() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("pipeline.reprocessar", { execucaoId: data.execucaoId, ordem: String(data.ordem) },
    () => reprocessarExecucao(supabaseAdmin, context.userId, data.execucaoId, data.ordem, data.somenteFalhas)));

export const revisarPipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ execucaoId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("pipeline.revisar", { execucaoId: data.execucaoId },
    () => revisarExecucao(supabaseAdmin, context.userId, data.execucaoId)));
