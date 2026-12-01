import { describe, expect, it } from "vitest";
import { montarPacotes } from "@/lib/pacotes";
import type { AnaliseConta } from "@/lib/upload-conta";

const conta = (procedimento: string, itens: [string, string, number, number][]) =>
  ({ procedimento, itens: itens.map(([descricao, categoria, quantidade, valorTotal]) => ({ descricao, categoria, quantidade, valorTotal, unidade: "", valorUnitario: null, pagina: null })) }) as unknown as AnaliseConta;

describe("montarPacotes", () => {
  it("faz a média por conta do mesmo procedimento e soma só custos, sem margem", () => {
    const [p] = montarPacotes([
      conta("Apendicectomia", [["Fio vicryl", "Materiais", 2, 40], ["Cefazolina", "Medicamentos", 2, 20]]),
      conta("apendicectomia ", [["Fio vicryl", "Materiais", 4, 80]]),
    ]);
    expect(p?.contas).toBe(2);
    expect(p?.itens.find((i) => i.descricao === "Fio vicryl")).toMatchObject({ qtdMedia: 3, custoMedio: 60 });
    expect(p?.itens.find((i) => i.descricao === "Cefazolina")).toMatchObject({ qtdMedia: 1, custoMedio: 10 });
    expect(p?.custoTotal).toBe(70);
  });
  it("separa procedimentos diferentes e ignora conta sem procedimento", () => {
    expect(montarPacotes([conta("A", [["x", "g", 1, 1]]), conta("B", [["x", "g", 1, 1]]), conta("", [["x", "g", 1, 1]])])).toHaveLength(2);
  });
  it("precifica itens sem valor pela média das referências reais de todas as contas", () => {
    const alvo = conta("Apendicectomia", [["Fio", "Materiais", 3, 0]]);
    const [p] = montarPacotes([alvo, conta("", [["Fio", "Materiais", 2, 40]]), conta("", [["Fio", "Materiais", 1, 30]])]);
    expect(p?.itens[0]).toMatchObject({ valorUnitarioMedio: 25, referencias: 2, custoMedio: 75 });
    expect(p?.custoTotal).toBe(75);
  });
  it("não representa ausência de preço como custo zero", () => {
    const [p] = montarPacotes([conta("A", [["Placa", "OPME", 1, 0]])]);
    expect(p?.custoTotal).toBeNull();
    expect(p?.semPreco).toBe(1);
    expect(p?.itens[0]?.custoMedio).toBeNull();
    expect(p?.grupos[0]?.custo).toBeNull();
  });
  it("não mistura referência por ampola com dose em mg", () => {
    const alvo = conta("A", [["Cefazolina", "Medicamentos", 2000, 0]]);
    const ref = conta("", [["Cefazolina", "Medicamentos", 1, 20]]);
    const dose = alvo.itens[0];
    const ampola = ref.itens[0];
    if (!dose || !ampola) throw new Error("Itens ausentes");
    dose.unidade = "MG";
    ampola.unidade = "AMP";
    expect(montarPacotes([alvo, ref])[0]?.custoTotal).toBeNull();
  });
});
