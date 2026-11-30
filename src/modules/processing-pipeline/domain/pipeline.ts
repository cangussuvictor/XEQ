/**
 * Esteira de processamento de conta — regras puras (sem banco, sem IA).
 * INGESTION e STORAGE do arquivo acontecem no envio (registrar_envio_conta + upload imutável);
 * a esteira começa conferindo o que foi salvo.
 */
export const ETAPAS = [
  { etapa: "validacao", timeoutSegundos: 30, maxTentativas: 3 },
  { etapa: "armazenamento", timeoutSegundos: 120, maxTentativas: 3 },
  { etapa: "identificacao", timeoutSegundos: 240, maxTentativas: 3 },
  { etapa: "extracao", timeoutSegundos: 240, maxTentativas: 3 },
  { etapa: "validacao_schema", timeoutSegundos: 30, maxTentativas: 2 },
  { etapa: "normalizacao", timeoutSegundos: 30, maxTentativas: 2 },
  { etapa: "reconciliacao", timeoutSegundos: 30, maxTentativas: 2 },
  { etapa: "auditoria", timeoutSegundos: 30, maxTentativas: 2 },
] as const;
export type Etapa = (typeof ETAPAS)[number]["etapa"];
/** Etapas com uma tarefa por lote de arquivos: falha num lote repete só aquele lote. */
export const ETAPAS_POR_LOTE: readonly Etapa[] = ["identificacao", "extracao"];

export const rotuloEtapa: Record<Etapa, string> = {
  validacao: "Validação do envio", armazenamento: "Conferência do armazenamento", identificacao: "Identificação dos documentos",
  extracao: "Leitura (OCR / extração)", validacao_schema: "Validação do formato", normalizacao: "Normalização",
  reconciliacao: "Reconciliação", auditoria: "Auditoria",
};

export interface TarefaPlanejada { etapa: Etapa; ordem: number; parte: number; max_tentativas: number; timeout_segundos: number; entrada: Record<string, unknown> }

export const ordemDe = (e: Etapa) => ETAPAS.findIndex((x) => x.etapa === e);

/** Tarefas de uma etapa. `lotes` = quantos lotes de arquivos únicos existem (etapas por lote). */
export function planejarEtapa(etapa: Etapa, lotes = 1): TarefaPlanejada[] {
  const def = ETAPAS[ordemDe(etapa)]!;
  const n = ETAPAS_POR_LOTE.includes(etapa) ? Math.max(1, lotes) : 1;
  return Array.from({ length: n }, (_, parte) => ({
    etapa, ordem: ordemDe(etapa), parte, max_tentativas: def.maxTentativas, timeout_segundos: def.timeoutSegundos, entrada: {},
  }));
}
/** Próxima etapa depois de `etapa`, ou [] quando a última termina (vai para revisão humana). */
export function proximaEtapa(etapa: Etapa, lotes: number): TarefaPlanejada[] {
  const prox = ETAPAS[ordemDe(etapa) + 1];
  return prox ? planejarEtapa(prox.etapa, lotes) : [];
}

/** Backoff exponencial com "full jitter": atraso aleatório entre 0 e min(teto, base·2^(n-1)). */
export function atrasoRetry(tentativa: number, aleatorio: () => number = Math.random, baseMs = 2000, tetoMs = 60_000): number {
  const teto = Math.min(tetoMs, baseMs * 2 ** Math.max(0, tentativa - 1));
  return Math.floor(aleatorio() * teto);
}

export type TipoFalha = "transitorio" | "permanente" | "timeout";

/**
 * Chave de idempotência da execução: conta + manifesto dos arquivos (caminho, tamanho — imutáveis
 * desde o envio) + versões de modelo, prompt e regras. Mesma entrada e mesmas versões = mesma execução.
 */
export function chaveExecucao(contaId: string, arquivos: { caminho: string; tamanho: number }[], versoes: { modelo: string; prompt: string; regras: string }): string {
  const manifesto = [...arquivos].sort((a, b) => a.caminho.localeCompare(b.caminho)).map((a) => `${a.caminho}:${a.tamanho}`).join("|");
  return `${contaId}|${manifesto}|${versoes.modelo}|${versoes.prompt}|${versoes.regras}`;
}

/** Deduplicação por conteúdo: arquivos com o mesmo hash são lidos uma vez só. */
export function arquivosUnicos<T extends { sha256: string; ordem: number }>(arquivos: T[]): { unicos: T[]; duplicados: { ordem: number; igualA: number }[] } {
  const vistos = new Map<string, number>();
  const unicos: T[] = []; const duplicados: { ordem: number; igualA: number }[] = [];
  for (const a of [...arquivos].sort((x, y) => x.ordem - y.ordem)) {
    const ja = vistos.get(a.sha256);
    if (ja === undefined) { vistos.set(a.sha256, a.ordem); unicos.push(a); } else duplicados.push({ ordem: a.ordem, igualA: ja });
  }
  return { unicos, duplicados };
}

/** Chave estável de um achado: o mesmo achado nunca é gravado duas vezes na mesma execução. */
export function chaveAchado(etapa: string, ...partes: (string | number | null | undefined)[]): string {
  return `${etapa}:${partes.map((p) => String(p ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|")}`;
}

/**
 * Transitória (vale tentar de novo): limite de taxa, rede, 5xx, armazenamento, resposta fora do formato.
 * Permanente (vai direto para dead-letter): créditos, permissão, requisição rejeitada, validação de negócio.
 */
export function classificarFalha(e: unknown): TipoFalha {
  const codigo = (e as { codigo?: string } | null)?.codigo;
  const causa = (e as { causa?: { httpStatus?: number; name?: string } } | null)?.causa;
  if (codigo === "VALIDACAO" || codigo === "CREDITOS_IA" || codigo === "NAO_ENCONTRADO") return "permanente";
  const st = causa?.httpStatus;
  if (st === 400 || st === 401 || st === 402 || st === 403 || st === 404 || st === 422) return "permanente";
  if (["PaymentRequiredError", "PermissionDeniedError", "RequestRejectedError", "AuthenticationError", "ConfigurationError"].includes(causa?.name ?? "")) return "permanente";
  if (causa?.name === "TimeoutError") return "timeout";
  return "transitorio";
}
