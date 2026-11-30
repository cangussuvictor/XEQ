/** Erros padronizados da aplicação. A mensagem é sempre segura para mostrar ao usuário; a causa fica só no servidor. */
export type CodigoErro =
  | "NAO_AUTENTICADO" | "NAO_ENCONTRADO" | "VALIDACAO" | "EM_PROCESSAMENTO"
  | "CREDITOS_IA" | "FALHA_IA" | "FALHA_ARMAZENAMENTO" | "FALHA_BANCO";

export class ErroAplicacao extends Error {
  readonly codigo: CodigoErro;
  readonly causa: unknown;
  constructor(codigo: CodigoErro, mensagem: string, causa?: unknown) {
    super(mensagem);
    this.name = "ErroAplicacao";
    this.codigo = codigo;
    this.causa = causa;
  }
}

const padrao: Record<CodigoErro, string> = {
  NAO_AUTENTICADO: "Entre na sua conta para continuar.",
  NAO_ENCONTRADO: "Registro não encontrado.",
  VALIDACAO: "Dados inválidos.",
  EM_PROCESSAMENTO: "Esta conta já está sendo lida. Aguarde terminar.",
  CREDITOS_IA: "Créditos de IA esgotados. Os arquivos continuam salvos para uma nova tentativa.",
  FALHA_IA: "Não foi possível concluir a leitura por IA. Os arquivos continuam salvos; tente novamente.",
  FALHA_ARMAZENAMENTO: "Não foi possível abrir os arquivos salvos.",
  FALHA_BANCO: "Não foi possível salvar no sistema. Tente novamente.",
};

export const erro = (codigo: CodigoErro, mensagem?: string, causa?: unknown) =>
  new ErroAplicacao(codigo, mensagem ?? padrao[codigo], causa);

/** Qualquer falha vira ErroAplicacao: desconhecidas são tratadas como falha de banco/infra, sem vazar detalhes. */
export function normalizarErro(e: unknown, codigoPadrao: CodigoErro = "FALHA_BANCO"): ErroAplicacao {
  return e instanceof ErroAplicacao ? e : erro(codigoPadrao, undefined, e);
}
