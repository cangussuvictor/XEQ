import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { RegistrarChamada } from "../application/telemetria";

/** Grava a telemetria com service role, sempre com o user_id da sessão. Falha de telemetria nunca derruba a leitura. */
export const registrarChamadaSupabase = (admin: SupabaseClient<Database>, userId: string): RegistrarChamada => async (m) => {
  const { error } = await admin.from("ia_chamadas").insert({
    user_id: userId, conta_id: m.contaId ?? null, execucao_id: m.execucaoId ?? null, etapa: m.etapa ?? null, parte: m.parte ?? null,
    operacao: m.operacao, provedor: m.provedor, modelo: m.modelo, versao_prompt: m.versaoPrompt, status: m.status,
    erro_codigo: m.erroCodigo, latencia_ms: m.latenciaMs, arquivos: m.arquivos, bytes_entrada: m.bytesEntrada,
    tokens_entrada: m.tokensEntrada, tokens_saida: m.tokensSaida, tokens_raciocinio: m.tokensRaciocinio,
    custo_estimado_creditos: m.custoEstimadoCreditos, gateway_request_id: m.gatewayRequestId,
  });
  if (error) console.error(JSON.stringify({ evento: "telemetria_ia_falhou", codigo: error.code }));
};
