import { describe, expect, it } from "vitest";
import { perdaItem, custosPorProcedimento, type Conta } from "../lib/xeq";

const base = { categoria: "Fios", setor: "Bloco cirúrgico", fonte: "Enfermagem" } as const;
describe("XEQ", () => {
  it("perda = (usado − cobrado) × preço", () => {
    expect(perdaItem({ ...base, descricao: "f", qtdUsada: 3, qtdCobrada: 1, precoUnit: 10, custoUnit: 4 })).toBe(20);
    expect(perdaItem({ ...base, descricao: "f", qtdUsada: 1, qtdCobrada: 2, precoUnit: 10, custoUnit: 4 })).toBe(0);
  });
  it("custo médio usa o que foi usado, por caso", () => {
    const c = (q: number): Conta => ({ id: "x", paciente: "", convenio: "", procedimento: "P", dias: 1,
      itens: [{ ...base, descricao: "f", qtdUsada: q, qtdCobrada: 0, precoUnit: 10, custoUnit: 5 }] });
    const [r] = custosPorProcedimento([c(2), c(4)], 0.2);
    expect(r?.custoMedio).toBe(15);
    expect(r?.pacoteSugerido).toBeCloseTo(18);
  });
});
