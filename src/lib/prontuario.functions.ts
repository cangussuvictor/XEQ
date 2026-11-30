import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lerAprazamentoIA } from "@/modules/ai-processing/infrastructure/gateway.server";
import { normalizarErro } from "@/modules/shared/erros";

const entrada = z.object({
  pdf: z.string().startsWith("data:application/pdf;base64,").max(15_000_000),
  medicacoes: z.array(z.string().max(200)).min(1).max(50),
});

export type LeituraAprazamento = { itens: { nome: string; checadasComCarimbo: number; checadasSemCarimbo: number }[]; erro?: string };

/** Conta, por medicação, os horários aprazados checados com e sem carimbo. Exige sessão: prontuário é dado sensível. */
export const lerAprazamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => entrada.parse(d))
  .handler(async ({ data }): Promise<LeituraAprazamento> => {
    try {
      return await lerAprazamentoIA(data.pdf, data.medicacoes);
    } catch (e) {
      const n = normalizarErro(e, "FALHA_IA");
      console.error(JSON.stringify({ evento: "operacao_falhou", operacao: "lerAprazamento", codigo: n.codigo }));
      return { itens: [], erro: n.codigo === "CREDITOS_IA" ? "Créditos de IA esgotados." : "Não foi possível ler o prontuário. Tente outro PDF." };
    }
  });
