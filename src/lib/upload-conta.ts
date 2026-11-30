export const TAMANHO_MAXIMO_CONTA = 20 * 1024 * 1024;
export const MAXIMO_ARQUIVOS_CONTA = 100;
export const TIPOS_CONTA = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

export interface ItemContaLida {
  descricao: string;
  categoria: string;
  quantidade: number | null;
  unidade: string;
  valorUnitario: number | null;
  valorTotal: number | null;
  pagina: number | null;
  /** De onde a IA leu o item: arquivo (ordinal no envio), página e trecho transcrito. Ausente em leituras antigas. */
  evidencia?: Evidencia | undefined;
}

export interface Evidencia { arquivo: number | null; pagina: number | null; trecho: string }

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

/** Quantas fotos vão em cada leitura da IA; contas grandes são lidas em partes. */
export const ARQUIVOS_POR_LOTE = 3;

export function dividirEmLotes<T>(lista: readonly T[], tamanho = ARQUIVOS_POR_LOTE): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

const chaveItem = (i: ItemContaLida) =>
  `${i.descricao.trim().toLowerCase().replace(/\s+/g, " ")}|${i.quantidade}|${i.valorTotal}`;

/**
 * Junta as leituras parciais de uma mesma conta. Um item idêntico (descrição, quantidade e total)
 * lido em lotes diferentes é tratado como foto sobreposta e entra uma vez; repetições dentro do
 * mesmo lote são mantidas. O total final vem do último lote que informou total.
 */
export function consolidarLeituras(partes: readonly AnaliseConta[]): AnaliseConta {
  const vistos = new Set<string>();
  const itens: ItemContaLida[] = [];
  for (const parte of partes) {
    const deste = new Set<string>();
    for (const item of parte.itens) {
      const k = chaveItem(item);
      if (vistos.has(k)) continue;
      deste.add(k);
      itens.push(item);
    }
    deste.forEach((k) => vistos.add(k));
  }
  const primeiro = (campo: "numeroConta" | "paciente" | "convenio" | "procedimento") =>
    partes.map((p) => p[campo].trim()).find(Boolean) ?? "";
  const totais = partes.map((p) => p.totalCobrado).filter((t): t is number => t !== null);
  return {
    numeroConta: primeiro("numeroConta"),
    paciente: primeiro("paciente"),
    convenio: primeiro("convenio"),
    procedimento: primeiro("procedimento"),
    totalCobrado: totais.length ? totais[totais.length - 1]! : null,
    resumo: `${itens.length} itens identificados em ${partes.length} parte(s) da conta completa.`,
    itens,
    alertas: [...new Set(partes.flatMap((p) => p.alertas))],
  };
}
