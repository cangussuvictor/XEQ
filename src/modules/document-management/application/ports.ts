import type { AnaliseConta } from "@/lib/upload-conta";
import type { LeituraDocumental, ResultadoAuditoria } from "@/lib/auditoria-documental";
import type { ArquivoPlanejado } from "../domain/envio";
import type { ContextoChamada } from "@/modules/ai-processing/application/telemetria";

/** Contratos que a camada de aplicação exige da infraestrutura. Nenhum detalhe de banco aparece aqui. */
export interface EnvioResumo { id: string; status: string; atualizadoEm: Date }
export interface ArquivoRef { nome: string; caminho: string; mime: string }

export interface RepositorioEnvios {
  buscar(id: string): Promise<EnvioResumo | null>;
  listarArquivos(id: string): Promise<ArquivoRef[]>;
  /** Transação: cria o envio e todos os arquivos, ou nada. */
  registrar(contaId: string, arquivos: ArquivoPlanejado[]): Promise<void>;
  excluir(contaId: string): Promise<void>;
  /** Atômico: marca "processando" só se não houver leitura ativa (ou se a ativa expirou). */
  /** Devolve o token da reserva, ou null se já há leitura ativa. */
  reservarLeitura(id: string, agora: Date, expiraAntes: Date): Promise<string | null>;
  /** Só grava se a reserva com este token ainda for a vigente; senão lança EM_PROCESSAMENTO. */
  concluirLeitura(id: string, token: string, analise: AnaliseConta): Promise<void>;
  registrarFalha(id: string, token: string, mensagem: string): Promise<void>;
  salvarConferencia(id: string, conferencia: ConferenciaDocumental): Promise<void>;
}

export interface Armazenamento {
  baixarComoDataUrl(arquivo: ArquivoRef): Promise<string>;
}

export interface ParteParaLeitura {
  indice: number; total: number; primeiroArquivo: number; totalArquivos: number;
  arquivos: { nome: string; mime: string; dataUrl: string }[];
}

export interface LeitorIA {
  readonly modelo: string;
  readonly versaoPrompt: string;
  lerParteConta(parte: ParteParaLeitura, ctx?: ContextoChamada): Promise<AnaliseConta>;
  lerParteDocumentos(parte: ParteParaLeitura, ctx?: ContextoChamada): Promise<LeituraDocumental>;
}

/** Resultado salvo da conferência: leitura bruta + resultado + versões para reproduzir. */
export interface ConferenciaDocumental {
  versao: 1;
  modelo: string;
  versaoPrompt: string;
  versaoRegras: string;
  em: string;
  leitura: LeituraDocumental;
  resultado: ResultadoAuditoria;
}
