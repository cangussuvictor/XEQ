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
    expect(p!.contas).toBe(2);
    expect(p!.itens.find((i) => i.descricao === "Fio vicryl")).toMatchObject({ qtdMedia: 3, custoMedio: 60 });
    expect(p!.itens.find((i) => i.descricao === "Cefazolina")).toMatchObject({ qtdMedia: 1, custoMedio: 10 });
    expect(p!.custoTotal).toBe(70);
  });
  it("separa procedimentos diferentes e ignora conta sem procedimento", () => {
    expect(montarPacotes([conta("A", [["x", "g", 1, 1]]), conta("B", [["x", "g", 1, 1]]), conta("", [["x", "g", 1, 1]])])).toHaveLength(2);
  });
});
