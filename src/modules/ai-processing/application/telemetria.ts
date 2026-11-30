/** Monitoramento em produção de cada chamada de IA (separado da avaliação offline). Nunca guarda conteúdo documental. */
export type StatusChamada = "ok" | "invalida" | "incompleta" | "falha" | "recusada";

export interface ContextoChamada { contaId?: string | undefined; execucaoId?: string | undefined; etapa?: string | undefined; parte?: number | undefined }

export interface MetaChamadaIA extends ContextoChamada {
  operacao: string;
  provedor: string;
  modelo: string;
  versaoPrompt: string;
  status: StatusChamada;
  erroCodigo: string | null;
  latenciaMs: number;
  arquivos: number;
  bytesEntrada: number;
  tokensEntrada: number | null;
  tokensSaida: number | null;
  tokensRaciocinio: number | null;
  custoEstimadoCreditos: number | null;
  gatewayRequestId: string | null;
}

export type RegistrarChamada = (m: MetaChamadaIA) => Promise<void>;

/**
 * Estimativa de custo em créditos por token, calibrada nos logs do AI Gateway deste projeto (30/11/2026,
 * openai/gpt-6.1-terra: ~0,003–0,02 créditos por mil tokens). O custo real fica nos logs do gateway;
 * esta estimativa serve para tendência e custo por documento/conta, não para faturar.
 */
export const CREDITOS_POR_TOKEN_ESTIMADO = 0.00001;
export const estimarCusto = (entrada: number | null, saida: number | null) =>
  entrada === null && saida === null ? null : Math.round(((entrada ?? 0) + (saida ?? 0)) * CREDITOS_POR_TOKEN_ESTIMADO * 1e6) / 1e6;
