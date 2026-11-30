/** O que mudou entre duas auditorias: versões, achados (por chave estável) e decisões finais. Pura e determinística. */
export interface AchadoComparavel { chave: string; regra: string; gravidade: string; titulo: string; detalhe: string; valor: number | null; decisao?: string | null; valorFinal?: number | null }
export interface ExecucaoComparavel { id: string; modelo: string; versaoPrompt: string; versaoRegras: string; documentos: { ordem: number; sha256: string | null }[]; achados: AchadoComparavel[] }

export interface Diferenca {
  versoes: { campo: "modelo" | "versaoPrompt" | "versaoRegras"; antes: string; depois: string }[];
  documentos: { ordem: number; antes: string | null; depois: string | null }[];
  novos: AchadoComparavel[];
  resolvidos: AchadoComparavel[];
  alterados: { chave: string; campos: { campo: string; antes: string | number | null; depois: string | number | null }[] }[];
  iguais: number;
}

const CAMPOS = ["regra", "gravidade", "titulo", "detalhe", "valor", "decisao", "valorFinal"] as const;

export function compararExecucoes(a: ExecucaoComparavel, b: ExecucaoComparavel): Diferenca {
  const versoes = (["modelo", "versaoPrompt", "versaoRegras"] as const).filter((c) => a[c] !== b[c]).map((c) => ({ campo: c, antes: a[c], depois: b[c] }));
  const ordens = [...new Set([...a.documentos, ...b.documentos].map((d) => d.ordem))].sort((x, y) => x - y);
  const documentos = ordens.map((o) => ({ ordem: o, antes: a.documentos.find((d) => d.ordem === o)?.sha256 ?? null, depois: b.documentos.find((d) => d.ordem === o)?.sha256 ?? null }))
    .filter((d) => d.antes !== d.depois);
  const ma = new Map(a.achados.map((x) => [x.chave, x])), mb = new Map(b.achados.map((x) => [x.chave, x]));
  const alterados: Diferenca["alterados"] = [];
  let iguais = 0;
  for (const [k, x] of ma) {
    const y = mb.get(k); if (!y) continue;
    const campos = CAMPOS.filter((c) => (x[c] ?? null) !== (y[c] ?? null)).map((c) => ({ campo: c, antes: x[c] ?? null, depois: y[c] ?? null }));
    if (campos.length) alterados.push({ chave: k, campos }); else iguais++;
  }
  return {
    versoes, documentos,
    novos: b.achados.filter((x) => !ma.has(x.chave)),
    resolvidos: a.achados.filter((x) => !mb.has(x.chave)),
    alterados, iguais,
  };
}
