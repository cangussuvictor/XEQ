import { describe, expect, it } from "vitest";
import { cruzar } from "../lib/cruzamento";

describe("cruzamento de documentos", () => {
  it("farmácia liberou 2 ampolas, ficha anestésica registra 1", () => {
    const [d, ...resto] = cruzar({ descricao: "Fentanil", categoria: "Medicamentos", precoUnit: 10, esperado: ["Farmácia", "Ficha anestésica"], qtd: { "Farmácia": 2, "Ficha anestésica": 1 } });
    expect(resto).toHaveLength(0);
    expect(d?.documento).toBe("Ficha anestésica");
    expect(d?.impacto).toBe(10);
  });
  it("item usado mas não descrito na descrição cirúrgica", () => {
    const ds = cruzar({ descricao: "Trocater", categoria: "Materiais", precoUnit: 380, esperado: ["Descrição cirúrgica", "Ficha de enfermagem"], qtd: { "Ficha de enfermagem": 1 } });
    expect(ds.map((d) => d.documento)).toEqual(["Descrição cirúrgica"]);
  });
  it("documentos que batem não geram divergência", () => {
    expect(cruzar({ descricao: "x", categoria: "OPME", precoUnit: 1, esperado: ["OPME", "Descrição cirúrgica"], qtd: { OPME: 1, "Descrição cirúrgica": 1 } })).toEqual([]);
  });
});

describe("regras por tipo de item", () => {
  it("documentos obrigatórios de cada tipo", async () => {
    const { regras } = await import("../lib/cruzamento");
    expect(regras["Anestésico local"]).toEqual(["Descrição cirúrgica", "Farmácia"]);
    expect(regras["Medicação anestésica"]).toEqual(["Ficha anestésica", "Farmácia"]);
    expect(regras["Fio cirúrgico"]).toEqual(["Descrição cirúrgica", "Farmácia"]);
    expect(regras["Material de enfermagem"]).toEqual(["Ficha de enfermagem"]);
  });
});

describe("OPME", () => {
  it("OPME exige registro da OPME e descrição cirúrgica", async () => {
    const { regras } = await import("../lib/cruzamento");
    expect(regras.OPME).toEqual(["OPME", "Descrição cirúrgica"]);
  });
  it("etiqueta confere lote, série e registro, ignorando pontuação", async () => {
    const { conferirEtiqueta } = await import("../lib/cruzamento");
    const r = conferirEtiqueta({ lote: "K24-7781", serie: "SN-559012", registroAnvisa: "10345160561" }, { lote: "k24 7781", serie: "SN559013", registroAnvisa: "1034.516.0561" });
    expect(r.map((l) => l.ok)).toEqual([true, false, true]);
  });
});
