import { describe, expect, it } from "vitest";
import { erroConteudo, tipoReal } from "@/modules/shared/assinatura-arquivo";

const enc = (s: string) => new TextEncoder().encode(s);
describe("validação de conteúdo do upload", () => {
  it("reconhece os tipos aceitos pelo conteúdo", () => {
    expect(tipoReal(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(tipoReal(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(tipoReal(enc("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(tipoReal(enc("%PDF-1.7\n"))).toBe("application/pdf");
  });
  it("recusa executável disfarçado de PDF", () => expect(erroConteudo(enc("MZ\x90\0"), "application/pdf")).toMatch(/não é PDF/));
  it("recusa HTML/SVG declarado como imagem", () => expect(erroConteudo(enc("<svg onload=alert(1)>"), "image/png")).not.toBeNull());
  it("recusa tipo declarado diferente do real", () => expect(erroConteudo(new Uint8Array([0xff, 0xd8, 0xff]), "image/png")).toMatch(/declarado/));
  it("recusa PDF com JavaScript", () => expect(erroConteudo(enc("%PDF-1.4\n1 0 obj << /OpenAction 2 0 R /JS (app.alert(1)) >>"), "application/pdf")).toMatch(/JavaScript/));
  it("aceita PDF comum", () => expect(erroConteudo(enc("%PDF-1.4\n1 0 obj << /Type /Catalog >>"), "application/pdf")).toBeNull());
});
