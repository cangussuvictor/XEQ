import { describe, expect, it } from "vitest";
import { gerarAlertas } from "@/lib/alertas";

const item = (o: object) => ({ descricao: "Dipirona", categoria: "MEDICAMENTOS — 17/11/2026", quantidade: 2, unidade: "amp", valorUnitario: 3, valorTotal: 6, pagina: 1, ...o });
const conta = (itens: object[], totalCobrado: number | null = 6) => ({ numeroConta: "", paciente: "", convenio: "", procedimento: "", resumo: "", totalCobrado, itens: itens.map(item), alertas: [] });

describe("gerarAlertas", () => {
  it("conta coerente não gera alerta", () => expect(gerarAlertas(conta([{}]))).toEqual([]));
  it("total da conta maior que os itens", () => expect(gerarAlertas(conta([{}], 10))[0]!.titulo).toMatch(/Total da conta/));
  it("cálculo divergente é alta", () => expect(gerarAlertas(conta([{ valorTotal: 9 }], 9)).some((a) => a.gravidade === "alta" && a.titulo.startsWith("Cálculo"))).toBe(true));
  it("mesmo item na mesma data duas vezes", () => expect(gerarAlertas(conta([{}, {}], 12)).some((a) => a.titulo.includes("duplicidade"))).toBe(true));
});
