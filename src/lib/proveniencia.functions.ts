import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { executarNaFronteira } from "@/modules/shared/fronteira";

/** Fronteiras de proveniência e revisão: autenticam, validam e delegam. Revisor = usuário da sessão. */
const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin;
const infra = () => import("@/modules/audit-evidence/infrastructure/supabase.server");

export const explicarAchado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ achadoId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("proveniencia.explicar", { achadoId: data.achadoId },
    async () => (await infra()).explicarAchado(await admin(), context.userId, data.achadoId)));

export const compararExecucoes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ antes: z.string().uuid(), depois: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("proveniencia.comparar", { antes: data.antes, depois: data.depois },
    async () => (await infra()).compararExecucoesDb(await admin(), context.userId, data.antes, data.depois)));

export const decidirAchado = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    achadoId: z.string().uuid(),
    decisao: z.enum(["confirmado", "rejeitado", "ajustado"]),
    valorFinal: z.number().nonnegative().max(1e9).nullable(),
    justificativa: z.string().trim().min(3).max(2000),
  }).refine((x) => x.decisao !== "ajustado" || x.valorFinal !== null, "Informe o valor ajustado.").parse(d))
  .handler(({ data, context }) => executarNaFronteira("proveniencia.decidir", { achadoId: data.achadoId },
    async () => (await infra()).decidirAchado(await admin(), context.userId, data.achadoId, data.decisao, data.valorFinal, data.justificativa)));

export const verificarLivroAuditoria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => executarNaFronteira("proveniencia.verificar", {},
    async () => (await infra()).verificarLivro(await admin(), context.userId)));
