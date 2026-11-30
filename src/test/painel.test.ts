import { describe, it, expect } from "vitest";
import { montarPainel, type ContaPainel } from "@/lib/painel";
import type { ResultadoAuditoria } from "@/lib/auditoria-documental";

const res = (over: Partial<ResultadoAuditoria>): ResultadoAuditoria => ({ documentosEnviados: [], documentosAusentes: [], itens: [], falhas: [], totalALancar: 0, ...over });
const conta = (over: Partial<ContaPainel>): ContaPainel => ({ id: "a", rotulo: "A", status: "concluida", criadaEm: "2026-01-01", total: 10, analise: null, resultado: null, ...over });
const item = (situacao: any, impacto: number) => ({ item: "x", tipoItem: "Material" as any, qtd: {}, aCobrar: 1, cobrado: 0, valorUnitario: impacto, situacao, impacto });

describe("montarPainel", () => {
  it("soma o que falta cobrar e o risco de glosa e prioriza o maior valor", () => {
    const p = montarPainel([
      conta({ id: "a", resultado: res({ itens: [item("Não cobrado", 100), item("Cobrado a mais", -40)] }) }),
      conta({ id: "b", resultado: res({ itens: [item("Não cobrado", 500)] }) }),
    ]);
    expect(p.aRecuperar).toBe(600);
    expect(p.riscoGlosa).toBe(40);
    expect(p.acoes[0]?.contaId).toBe("b");
  });
  it("pede conferência quando a conta ainda não teve documentos conferidos", () => {
    const p = montarPainel([conta({})]);
    expect(p.acoes.map((a) => a.titulo)).toContain("Conferir documentos do prontuário");
    expect(p.contasComPendencia).toBe(1);
  });
});
