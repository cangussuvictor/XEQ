import { dividirEmLotes } from "@/lib/upload-conta";
import { erro } from "@/modules/shared/erros";
import type { Armazenamento, ArquivoRef, ParteParaLeitura } from "./ports";

/** Lê os arquivos em partes (duas por vez) para não estourar memória e tempo do servidor. */
export async function lerEmPartes<T>(arquivos: ArquivoRef[], armazenamento: Armazenamento, ler: (p: ParteParaLeitura) => Promise<T>): Promise<T[]> {
  const lotes = dividirEmLotes(arquivos);
  const tamanho = lotes[0]?.length ?? 0;
  const lerLote = async (lote: ArquivoRef[], n: number) => {
    const baixados = [];
    for (const a of lote) {
      try { baixados.push({ nome: a.nome, mime: a.mime, dataUrl: await armazenamento.baixarComoDataUrl(a) }); }
      catch (e) { throw erro("FALHA_ARMAZENAMENTO", `Não foi possível abrir o arquivo ${a.nome}.`, e); }
    }
    return ler({ indice: n, total: lotes.length, primeiroArquivo: n * tamanho + 1, totalArquivos: arquivos.length, arquivos: baixados });
  };
  const partes: T[] = [];
  for (let n = 0; n < lotes.length; n += 2) {
    partes.push(...await Promise.all(lotes.slice(n, n + 2).map((l, k) => lerLote(l, n + k))));
  }
  return partes;
}
