import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lerEtiquetaIA } from "@/modules/ai-processing/infrastructure/gateway.server";
import { normalizarErro } from "@/modules/shared/erros";

const entrada = z.object({ imagem: z.string().startsWith("data:image/").max(8_000_000) });

export type LeituraEtiqueta = { lote: string; serie: string; registroAnvisa: string; erro?: string };

/** Lê lote, série e registro ANVISA na foto da etiqueta de OPME. Exige sessão: processa dado de paciente e gasta créditos de IA. */
export const lerEtiqueta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => entrada.parse(d))
  .handler(async ({ data, context }): Promise<LeituraEtiqueta> => {
    try {
      return await lerEtiquetaIA(data.imagem, async (m) => { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); const { registrarChamadaSupabase } = await import("@/modules/ai-processing/infrastructure/telemetria.server"); await registrarChamadaSupabase(supabaseAdmin, context.userId)(m); });
    } catch (e) {
      const n = normalizarErro(e, "FALHA_IA");
      console.error(JSON.stringify({ evento: "operacao_falhou", operacao: "lerEtiqueta", codigo: n.codigo }));
      return { lote: "", serie: "", registroAnvisa: "", erro: n.codigo === "CREDITOS_IA" ? "Créditos de IA esgotados." : "Não foi possível ler a etiqueta. Tente outra foto." };
    }
  });
