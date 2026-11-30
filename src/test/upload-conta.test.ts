import { describe, expect, it } from "vitest";
import { erroArquivoConta, TAMANHO_MAXIMO_CONTA } from "@/lib/upload-conta";

describe("upload de conta hospitalar", () => {
  it("aceita PDF de até exatamente 20 MB", () => {
    expect(TAMANHO_MAXIMO_CONTA).toBe(20 * 1024 * 1024);
    expect(erroArquivoConta({ type: "application/pdf", size: TAMANHO_MAXIMO_CONTA })).toBeNull();
  });

  it("recusa arquivo acima de 20 MB", () => {
    expect(erroArquivoConta({ type: "application/pdf", size: TAMANHO_MAXIMO_CONTA + 1 })).toContain("20 MB");
  });

  it("recusa formatos que a leitura não aceita", () => {
    expect(erroArquivoConta({ type: "application/vnd.ms-excel", size: 1000 })).toContain("PDF");
  });
});
