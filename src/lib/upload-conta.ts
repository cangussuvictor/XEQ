export const TAMANHO_MAXIMO_CONTA = 20 * 1024 * 1024;
export const MAXIMO_ARQUIVOS_CONTA = 20;
export const TIPOS_CONTA = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

export interface ItemContaLida {
  descricao: string;
  categoria: string;
  quantidade: number | null;
  unidade: string;
  valorUnitario: number | null;
  valorTotal: number | null;
  pagina: number | null;
}

export interface AnaliseConta {
  numeroConta: string;
  paciente: string;
  convenio: string;
  procedimento: string;
  totalCobrado: number | null;
  resumo: string;
  itens: ItemContaLida[];
  alertas: string[];
}

/** Valida o arquivo antes de criar metadados ou ocupar espaço no armazenamento privado. */
export function erroArquivoConta(arquivo: { type: string; size: number }): string | null {
  if (!(TIPOS_CONTA as readonly string[]).includes(arquivo.type)) {
    return "Envie a conta em PDF, JPG, PNG ou WebP.";
  }
  if (arquivo.size <= 0) return "O arquivo está vazio.";
  if (arquivo.size > TAMANHO_MAXIMO_CONTA) return "O arquivo deve ter no máximo 20 MB.";
  return null;
}

/** Todas as fotos selecionadas juntas formam uma única conta hospitalar. */
export function erroArquivosConta(arquivos: readonly { name: string; type: string; size: number }[]): string | null {
  if (arquivos.length === 0) return "Selecione pelo menos uma foto ou um PDF da conta.";
  if (arquivos.length > MAXIMO_ARQUIVOS_CONTA) {
    return `Envie no máximo ${MAXIMO_ARQUIVOS_CONTA} arquivos por conta.`;
  }
  for (const arquivo of arquivos) {
    const erro = erroArquivoConta(arquivo);
    if (erro) return `${arquivo.name}: ${erro}`;
  }
  return null;
}
