import type { Etapa, TarefaPlanejada, TipoFalha } from "../domain/pipeline";

export interface TarefaReivindicada {
  id: string; execucaoId: string; etapa: Etapa; parte: number; tentativas: number; maxTentativas: number; leaseToken: string;
}
/** Proveniência do achado: de quais documentos (ordem + sha256) e trechos ele saiu, e com quais entradas a regra rodou. */
export interface Proveniencia {
  documentos?: { ordem: number; sha256: string }[];
  evidencias?: { arquivo: number | null; pagina: number | null; trecho: string; documento?: string }[];
  entradas?: Record<string, unknown>;
}
export interface Achado { chave: string; regra: string; gravidade: "alta" | "media" | "baixa"; titulo: string; detalhe: string; valor: number | null; proveniencia?: Proveniencia }
export interface EfeitoConta {
  analise: unknown; auditoria_documental: unknown; total_cobrado: number | null;
  numero_conta: string; paciente: string; convenio: string; procedimento: string;
}
export type ResultadoConclusao = "ok" | "obsoleta" | "cancelada";

/** Fila persistida (tabela pipeline_tarefas). Entrega at-least-once: uma tarefa pode ser executada mais de uma vez. */
export interface FilaPipeline {
  iniciar(contaId: string, chave: string, versoes: { modelo: string; prompt: string; regras: string }, tarefas: TarefaPlanejada[]): Promise<{ execucaoId: string; nova: boolean }>;
  reivindicar(execucaoId: string): Promise<TarefaReivindicada | null>;
  /** Só grava se o lease ainda for desta execução da tarefa (fencing). Resultado, achados, efeito e próxima etapa: uma transação. */
  concluir(t: TarefaReivindicada, resultado: unknown, proximas: TarefaPlanejada[], achados: Achado[], efeito: EfeitoConta | null): Promise<ResultadoConclusao>;
  falhar(t: TarefaReivindicada, mensagem: string, tipo: TipoFalha, atrasoMs: number): Promise<"retry" | "morta" | "obsoleta">;
  resultados(execucaoId: string): Promise<{ etapa: Etapa; parte: number; resultado: unknown }[]>;
  contaDaExecucao(execucaoId: string): Promise<string>;
}

export interface ArquivoConta { ordem: number; nome: string; caminho: string; mime: string; tamanho: number }
export interface FonteArquivos {
  listar(contaId: string): Promise<ArquivoConta[]>;
  baixar(a: ArquivoConta): Promise<Uint8Array>;
  gravarHash(contaId: string, ordem: number, sha256: string): Promise<void>;
}
