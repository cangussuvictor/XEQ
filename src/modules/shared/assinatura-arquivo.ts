/**
 * Validação de conteúdo (magic bytes): o MIME declarado pelo navegador não é confiável (OWASP ASVS V12.2).
 * Aceita só PDF, JPEG, PNG e WebP cujo conteúdo corresponda ao tipo declarado.
 */
const comeca = (b: Uint8Array, sig: number[], off = 0) => sig.every((x, i) => b[off + i] === x);

export function tipoReal(b: Uint8Array): "application/pdf" | "image/jpeg" | "image/png" | "image/webp" | null {
  if (comeca(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (comeca(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (comeca(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (comeca(b, [0x52, 0x49, 0x46, 0x46]) && comeca(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** PDF com JavaScript ou ação automática é recusado: não precisamos de PDF ativo para ler conta. */
export function pdfAtivo(b: Uint8Array): boolean {
  const t = new TextDecoder("latin1").decode(b);
  return /\/(JavaScript|JS|OpenAction|Launch|EmbeddedFile|RichMedia)\b/.test(t);
}

export function erroConteudo(b: Uint8Array, mimeDeclarado: string): string | null {
  const real = tipoReal(b);
  if (!real) return "conteúdo não é PDF, JPEG, PNG ou WebP";
  if (real !== mimeDeclarado) return `conteúdo é ${real}, mas foi declarado como ${mimeDeclarado}`;
  if (real === "application/pdf" && pdfAtivo(b)) return "PDF contém JavaScript, anexos ou ações automáticas";
  return null;
}
