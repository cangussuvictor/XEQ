/** Máquina de estados da leitura de um envio. Regras puras, sem banco. */
export type StatusEnvio = "enviado" | "processando" | "concluida" | "erro";

/** Uma leitura parada há mais que isso é considerada interrompida e pode ser retomada. */
export const PRAZO_PROCESSAMENTO_MS = 10 * 60 * 1000;

export const limiteExpiracao = (agora: Date) => new Date(agora.getTime() - PRAZO_PROCESSAMENTO_MS);

/** Invariante: só uma leitura ativa por envio. "processando" recente bloqueia; expirado libera. */
export function podeReservar(status: string, atualizadoEm: Date, agora: Date): boolean {
  if (status !== "processando") return true;
  return atualizadoEm.getTime() < limiteExpiracao(agora).getTime();
}
