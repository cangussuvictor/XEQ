import { describe, expect, it } from "vitest";
import { auditarDocumentos, type LeituraDocumental, type RegistroDocumento } from "../lib/auditoria-documental";

const reg = (p: Partial<RegistroDocumento> & Pick<RegistroDocumento, "documento" | "item" | "tipoItem">): RegistroDocumento =>
  ({ quantidade: 1, unidade: "", valorUnitario: null, lote: "", serie: "", registroAnvisa: "", ...p });
const leitura = (registros: RegistroDocumento[]): LeituraDocumental =>
  ({ paciente: "", convenio: "", procedimento: "", documentos: [], registros, falhasObservadas: [] });

describe("auditoria documental", () => {
  it("OPME cobrada sem estar na descrição cirúrgica e sem etiqueta gera falhas graves", () => {
    const r = auditarDocumentos(leitura([
      reg({ documento: "OPME", item: "Clip Hemolok", tipoItem: "OPME" }),
      reg({ documento: "Descrição cirúrgica", item: "Apendicectomia", tipoItem: "Procedimento" }),
      reg({ documento: "Conta", item: "HEMOLOK", tipoItem: "OPME", valorUnitario: 300 }),
    ]));
    const m = r.falhas.filter((f) => f.item === "Clip Hemolok").map((f) => f.mensagem);
    expect(m).toContain("OPME registra 1, mas Descrição cirúrgica não registra o item");
    expect(m).toContain("OPME sem etiqueta com lote, série e registro ANVISA");
  });
  it("item registrado nos documentos e não lançado na conta entra como a lançar", () => {
    const r = auditarDocumentos(leitura([
      reg({ documento: "Ficha anestésica", item: "Fentanil", tipoItem: "Medicação anestésica", quantidade: 2 }),
      reg({ documento: "Farmácia", item: "Fentanil", tipoItem: "Medicação anestésica", quantidade: 2, valorUnitario: 10 }),
      reg({ documento: "Conta", item: "Dipirona", tipoItem: "Medicamento" }),
    ]));
    const f = r.itens.find((i) => i.item === "Fentanil")!;
    expect(f.situacao).toBe("Não cobrado");
    expect(f.impacto).toBe(20);
    expect(r.totalALancar).toBe(20);
  });
  it("medicação na enfermaria: só o checado com carimbo é cobrável", () => {
    const r = auditarDocumentos(leitura([
      reg({ documento: "Prescrição", item: "Ceftriaxona", tipoItem: "Medicamento", quantidade: 10 }),
      reg({ documento: "Checagem/aprazamento", item: "Ceftriaxona", tipoItem: "Medicamento", quantidade: 8 }),
      reg({ documento: "Conta", item: "Ceftriaxona 1g", tipoItem: "Medicamento", quantidade: 10, valorUnitario: 5 }),
    ]));
    const c = r.itens[0]!;
    expect(c.aCobrar).toBe(8);
    expect(c.situacao).toBe("Cobrado a mais");
    expect(c.impacto).toBe(-10);
  });
});

describe("ficha de sala, evolução de enfermagem e preço do banco", () => {
  it("ficha de sala vale como registro da farmácia no bloco", () => {
    const r = auditarDocumentos(leitura([
      reg({ documento: "Ficha anestésica", item: "Fentanil", tipoItem: "Medicação anestésica", quantidade: 2 }),
      reg({ documento: "Gasto de sala", item: "Fentanil", tipoItem: "Medicação anestésica", quantidade: 1 }),
    ]));
    expect(r.documentosAusentes).not.toContain("Farmácia");
    expect(r.falhas.map((f) => f.mensagem)).toContain("Ficha anestésica registra 2, mas Farmácia registra só 1");
  });
  it("evolução diária de enfermagem comprova jelco, agulha, seringa e equipo", () => {
    const r = auditarDocumentos(leitura([
      reg({ documento: "Evolução", item: "Jelco 20", tipoItem: "Material de enfermagem", quantidade: 2 }),
      reg({ documento: "Conta", item: "Jelco 20", tipoItem: "Material de enfermagem", quantidade: 1, valorUnitario: 4 }),
    ]));
    expect(r.documentosAusentes).not.toContain("Ficha de enfermagem");
    expect(r.itens[0]).toMatchObject({ aCobrar: 2, cobrado: 1, situacao: "Cobrado a menos", impacto: 4 });
  });
  it("item não cobrado sem preço na conta é precificado pelo banco de contas", () => {
    const r = auditarDocumentos(leitura([
      reg({ documento: "Ficha de enfermagem", item: "Seringa 10ml", tipoItem: "Material de enfermagem", quantidade: 3 }),
      reg({ documento: "Conta", item: "Dipirona", tipoItem: "Medicamento", quantidade: 0 }),
    ]), { "SERINGA 10ML": 1.5 });
    const i = r.itens.find((x) => x.item === "Seringa 10ml")!;
    expect(i).toMatchObject({ valorUnitario: 1.5, origemPreco: "banco", impacto: 4.5 });
  });
});
