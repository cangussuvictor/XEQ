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
