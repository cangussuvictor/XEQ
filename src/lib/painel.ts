import type { AnaliseConta } from "@/lib/upload-conta";
import type { ResultadoAuditoria } from "@/lib/auditoria-documental";
import { gerarAlertas } from "@/lib/alertas";

/** Dados mínimos de uma conta enviada para o painel do gestor. */
export interface ContaPainel {
  id: string; rotulo: string; status: string; criadaEm: string; total: number | null;
  analise: AnaliseConta | null; resultado: ResultadoAuditoria | null;
}
export type Prioridade = "alta" | "media" | "baixa";
export interface Acao { contaId: string; conta: string; prioridade: Prioridade; titulo: string; valor: number | null }
export interface Painel {
  analisadas: number; aRecuperar: number; riscoGlosa: number; contasComPendencia: number; acoes: Acao[];
}

const peso: Record<Prioridade, number> = { alta: 0, media: 1, baixa: 2 };
const PARADA_MS = 30 * 60 * 1000;

/** Transforma as contas já analisadas na lista do que o gestor precisa fazer, da mais urgente/valiosa para a menor. */
export function montarPainel(contas: readonly ContaPainel[], agora = Date.now()): Painel {
  const acoes: Acao[] = [];
  let aRecuperar = 0, riscoGlosa = 0, analisadas = 0;
  for (const c of contas) {
    const add = (prioridade: Prioridade, titulo: string, valor: number | null = null) =>
      acoes.push({ contaId: c.id, conta: c.rotulo, prioridade, titulo, valor });
    if (c.status !== "concluida") {
      if (c.status !== "erro" && agora - new Date(c.criadaEm).getTime() > PARADA_MS) add("baixa", "Leitura parada — retomar ou descartar");
      else if (c.status === "erro") add("media", "Leitura falhou — reenviar arquivos");
      continue;
    }
    analisadas++;
    if (c.analise) {
      const altas = gerarAlertas(c.analise).filter((a) => a.gravidade === "alta").length;
      if (altas) add("alta", `Corrigir ${altas} erro${altas > 1 ? "s" : ""} de cálculo/total na conta`);
    }
    const r = c.resultado;
    if (!r) { add("media", "Conferir documentos do prontuário"); continue; }
    const naoCobrados = r.itens.filter((i) => i.situacao === "Não cobrado" || i.situacao === "Cobrado a menos");
    const ganho = naoCobrados.reduce((s, i) => s + Math.max(i.impacto ?? 0, 0), 0);
    const glosa = r.itens.reduce((s, i) => s + Math.max(-(i.impacto ?? 0), 0), 0);
    aRecuperar += ganho; riscoGlosa += glosa;
    if (naoCobrados.length) add("alta", `Lançar ${naoCobrados.length} ite${naoCobrados.length > 1 ? "ns" : "m"} usado${naoCobrados.length > 1 ? "s" : ""} e não cobrado${naoCobrados.length > 1 ? "s" : ""}`, ganho || null);
    const falhasAltas = r.falhas.filter((f) => f.gravidade === "alta").length;
    if (falhasAltas) add("alta", `Resolver ${falhasAltas} falha${falhasAltas > 1 ? "s" : ""} de documentação (risco de glosa)`, glosa || null);
    if (r.documentosAusentes.length) add("media", `Pedir documentos: ${r.documentosAusentes.join(", ")}`);
  }
  acoes.sort((a, b) => peso[a.prioridade] - peso[b.prioridade] || (b.valor ?? 0) - (a.valor ?? 0));
  return {
    analisadas, aRecuperar, riscoGlosa, acoes,
    contasComPendencia: new Set(acoes.filter((a) => a.prioridade !== "baixa").map((a) => a.contaId)).size,
  };
}
