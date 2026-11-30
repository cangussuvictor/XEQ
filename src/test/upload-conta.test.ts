import { describe, expect, it } from "vitest";
import {
  erroArquivoConta,
  erroArquivosConta,
  MAXIMO_ARQUIVOS_CONTA,
  TAMANHO_MAXIMO_CONTA,
} from "@/lib/upload-conta";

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

  it("aceita várias fotos juntas como uma única conta", () => {
    expect(erroArquivosConta([
      { name: "pagina-1.jpg", type: "image/jpeg", size: 500_000 },
      { name: "pagina-2.png", type: "image/png", size: 700_000 },
      { name: "pagina-3.webp", type: "image/webp", size: 600_000 },
    ])).toBeNull();
  });

  it("limita cada conta a 20 arquivos", () => {
    expect(MAXIMO_ARQUIVOS_CONTA).toBe(20);
    const arquivos = Array.from({ length: 21 }, (_, indice) => ({
      name: `foto-${indice + 1}.jpg`,
      type: "image/jpeg",
      size: 500_000,
    }));
    expect(erroArquivosConta(arquivos)).toContain("20 arquivos");
  });

  it("aponta qual foto do envio múltiplo precisa ser substituída", () => {
    expect(erroArquivosConta([
      { name: "pagina-1.jpg", type: "image/jpeg", size: 500_000 },
      { name: "pagina-2.jpg", type: "image/jpeg", size: TAMANHO_MAXIMO_CONTA + 1 },
    ])).toContain("pagina-2.jpg");
  });
});
