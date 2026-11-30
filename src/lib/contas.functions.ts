import { MAXIMO_ARQUIVOS_CONTA } from "@/lib/upload-conta";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { executarNaFronteira } from "@/modules/shared/fronteira";
import { cancelarEnvio, conferirDocumentos, lerConta, registrarEnvio, type Dependencias } from "@/modules/document-management/application/casos-de-uso";
import { armazenamentoSupabase, repositorioEnviosSupabase } from "@/modules/document-management/infrastructure/supabase.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { registrarChamadaSupabase } from "@/modules/ai-processing/infrastructure/telemetria.server";
import { criarLeitorGateway } from "@/modules/ai-processing/infrastructure/gateway.server";
import type { AnaliseConta } from "@/lib/upload-conta";
import type { ConferenciaDocumental } from "@/modules/document-management/application/ports";

/** Fronteiras HTTP do Document Management: autenticam, validam o DTO e delegam ao caso de uso. Nenhuma regra aqui. */
type Ctx = { supabase: Parameters<typeof repositorioEnviosSupabase>[0]; userId: string };
const deps = (c: Ctx): Dependencias => ({
  envios: repositorioEnviosSupabase(c.supabase, supabaseAdmin, c.userId), armazenamento: armazenamentoSupabase(c.supabase), ia: criarLeitorGateway(registrarChamadaSupabase(supabaseAdmin, c.userId)), agora: () => new Date(),
});
const porId = z.object({ id: z.string().uuid() });

export const registrarEnvioConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    contaId: z.string().uuid(),
    arquivos: z.array(z.object({ nome: z.string().min(1).max(255), mime: z.string().max(100), tamanho: z.number().int() })).min(1).max(MAXIMO_ARQUIVOS_CONTA),
  }).parse(d))
  .handler(({ data, context }) => executarNaFronteira("registrarEnvio", { contaId: data.contaId, usuario: context.userId },
    () => registrarEnvio(deps(context), { usuarioId: context.userId, contaId: data.contaId, arquivos: data.arquivos })));

export const cancelarEnvioConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => porId.parse(d))
  .handler(({ data, context }) => executarNaFronteira("cancelarEnvio", { contaId: data.id }, () => cancelarEnvio(deps(context), { contaId: data.id })));

export const analisarConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => porId.parse(d))
  .handler(({ data, context }): Promise<AnaliseConta> =>
    executarNaFronteira("lerConta", { contaId: data.id }, () => lerConta(deps(context), { contaId: data.id })));

export const lerDocumentosConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => porId.parse(d))
  .handler(({ data, context }): Promise<ConferenciaDocumental> =>
    executarNaFronteira("conferirDocumentos", { contaId: data.id }, () => conferirDocumentos(deps(context), { contaId: data.id })));
