import { erroArquivosConta } from "@/lib/upload-conta";

export interface ArquivoDeclarado { nome: string; mime: string; tamanho: number }
export interface ArquivoPlanejado { nome_arquivo: string; caminho_arquivo: string; tipo_mime: string; tamanho_bytes: number; ordem: number }

const nomeSeguro = (nome: string, i: number) =>
  nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-110) || `arquivo-${i + 1}`;

/**
 * Planeja onde cada arquivo do envio será guardado.
 * Invariantes: 1 a 100 arquivos válidos; todo caminho fica em <usuario>/<envio>/; ordem começa em 1, sem repetição.
 * Devolve a mensagem de validação quando o envio é inválido.
 */
export function planejarEnvio(usuarioId: string, contaId: string, arquivos: readonly ArquivoDeclarado[]): ArquivoPlanejado[] | string {
  const invalido = erroArquivosConta(arquivos.map((a) => ({ name: a.nome, type: a.mime, size: a.tamanho })));
  if (invalido) return invalido;
  return arquivos.map((a, i) => ({
    nome_arquivo: a.nome,
    caminho_arquivo: `${usuarioId}/${contaId}/${String(i + 1).padStart(2, "0")}-${nomeSeguro(a.nome, i)}`,
    tipo_mime: a.mime,
    tamanho_bytes: a.tamanho,
    ordem: i + 1,
  }));
}
