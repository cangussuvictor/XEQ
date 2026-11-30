import { describe, expect, it } from "vitest";
import { cruzarMedicacao, quantidadeFaturavel, quantidadePrescrita, receitaPerdida, checarExame, type Medicacao } from "@/lib/enfermaria";

const ceftri: Medicacao = { nome: "Ceftriaxona 1g", dose: 1000, conteudo: 1000, unidade: "mg", intervaloHoras: 12, dias: 1, precoUnit: 10, dispensadoFarmacia: 2, registradoTecnica: 2, aprazadasComCarimbo: 2, cobradoConta: 2 };

describe("enfermaria", () => {
  it("ceftriaxona 12/12h por 1 dia gera 2 ampolas", () => expect(quantidadePrescrita(ceftri)).toBe(2));
  it("dose maior que a ampola soma ampolas por aplicação", () => expect(quantidadePrescrita({ ...ceftri, dose: 2000, dias: 3 })).toBe(12));
  it("tudo batendo não gera divergência", () => expect(cruzarMedicacao(ceftri)).toEqual([]));
  it("farmácia dispensando menos que a prescrição diverge", () =>
    expect(cruzarMedicacao({ ...ceftri, dispensadoFarmacia: 1 }).map((d) => d.documento)).toEqual(["Farmácia"]));
  it("sem carimbo no aprazamento não é faturável", () => {
    const m = { ...ceftri, aprazadasComCarimbo: 1, cobradoConta: 1 };
    expect(quantidadeFaturavel(m)).toBe(1);
    expect(cruzarMedicacao(m).map((d) => d.documento)).toEqual(["Aprazamento com carimbo"]);
  });
  it("confirmado e não cobrado é receita perdida", () => expect(receitaPerdida({ ...ceftri, cobradoConta: 1 })).toBe(10));
  it("exame realizado e não cobrado é sinalizado", () =>
    expect(checarExame({ nome: "PCR", solicitado: true, realizado: true, cobrado: false, preco: 1 })).toBeDefined());
});
