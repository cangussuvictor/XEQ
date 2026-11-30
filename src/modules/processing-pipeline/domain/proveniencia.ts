import type { Evidencia } from "@/lib/upload-conta";
import { mesmoItem } from "@/lib/auditoria-documental";
import type { Proveniencia } from "../application/ports";

/** arquivo-N (ordinal lido pela IA) → ordem e sha256 do documento original. */
export function mapaDocumentos(arm: { arquivos: { ordem: number; sha256: string }[]; lotes: number[][] }) {
  const ordens = arm.lotes.flat();
  return (n: number | null) => {
    if (n === null) return null;
    const ordem = ordens[n - 1];
    const a = arm.arquivos.find((x) => x.ordem === ordem);
    return a ? { ordem: a.ordem, sha256: a.sha256 } : null;
  };
}

/** Junta evidências que sustentam um achado e os documentos (versão = sha256) de onde vieram. */
export function proveniencia(
  doc: ReturnType<typeof mapaDocumentos>,
  fontes: readonly { evidencia?: Evidencia | undefined; documento?: string }[],
  entradas?: Record<string, unknown>,
): Proveniencia {
  const evidencias = fontes.filter((f) => f.evidencia).map((f) => ({ ...f.evidencia!, ...(f.documento ? { documento: f.documento } : {}) }));
  const documentos = [...new Map(evidencias.map((e) => doc(e.arquivo)).filter((x): x is { ordem: number; sha256: string } => !!x).map((x) => [x.ordem, x])).values()]
    .sort((a, b) => a.ordem - b.ordem);
  return { documentos, evidencias, ...(entradas ? { entradas } : {}) };
}

export const registrosDoItem = <T extends { item: string }>(registros: readonly T[], item: string) => registros.filter((r) => mesmoItem(r.item, item));
