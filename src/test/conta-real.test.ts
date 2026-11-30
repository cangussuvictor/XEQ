import { describe, expect, it } from "vitest";
import { diferencaCalculo, resumirConta, separarCategoria } from "@/lib/conta-real";

const item = (categoria: string, quantidade: number | null, valorUnitario: number | null, valorTotal: number | null) =>
  ({ descricao: "x", categoria, quantidade, unidade: "", valorUnitario, valorTotal, pagina: null });

describe("conta real", () => {
  it("separa o dia do grupo", () => {
    expect(separarCategoria("MEDICAMENTOS — 17/11/2026")).toEqual({ grupo: "MEDICAMENTOS", data: "17/11/2026" });
  });
  it("aponta total diferente de quantidade × unitário, tolerando 1 centavo", () => {
    expect(diferencaCalculo(item("RX", 1, 36, 40.62))).toBe(4.62);
    expect(diferencaCalculo(item("HEMOGRAMA", 2, 10.88, 21.75))).toBeNull();
    expect(diferencaCalculo(item("X", null, 1, 1))).toBeNull();
  });
  it("mostra quanto do total da conta não foi identificado nos itens", () => {
    const r = resumirConta({ numeroConta: "", paciente: "", convenio: "", procedimento: "", resumo: "", alertas: [], totalCobrado: 100,
      itens: [item("MEDICAMENTOS", 1, 10, 10), item("MEDICAMENTOS — 17/11/2026", 2, 5, 10), item("DIARIAS", 1, 30, 30)] });
    expect(r.somaItens).toBe(50);
    expect(r.naoIdentificado).toBe(50);
    expect(r.porGrupo[0]).toEqual({ grupo: "DIARIAS", itens: 1, valor: 30 });
    expect(r.porGrupo[1]).toEqual({ grupo: "MEDICAMENTOS", itens: 2, valor: 20 });
  });
});
