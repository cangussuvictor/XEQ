/**
 * Cadeia de hashes do livro de auditoria (verificação independente do banco).
 * hash_n = SHA-256( "v1|seq|user_id|tipo|entidade_id|created_at(UTC, µs)|hash_{n-1} ou GENESIS|carga::text" )
 * Igual a public.livro_texto_canonico no banco. carga::text é o jsonb serializado pelo Postgres (forma canônica do jsonb).
 */
export interface RegistroLivro {
  seq: number; user_id: string; tipo: string; entidade_id: string | null;
  created_at: string; hash_anterior: string | null; hash: string; carga_texto: string;
}

/** created_at no formato do banco: 2026-11-30T20:44:01.123456Z (sempre 6 casas). */
export function instanteCanonico(iso: string): string {
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/);
  if (!m) throw new Error(`instante inválido: ${iso}`);
  const [, d, h, frac = "", tz = "Z"] = m;
  if (tz === "Z" || /^[+-]00(:?00)?$/.test(tz)) return `${d}T${h}.${frac.padEnd(6, "0").slice(0, 6)}Z`;
  const ms = Date.parse(`${d}T${h}${tz.length === 3 ? tz + ":00" : tz}`);
  return `${new Date(ms).toISOString().slice(0, 19)}.${frac.padEnd(6, "0").slice(0, 6)}Z`;
}

export const textoCanonico = (r: Omit<RegistroLivro, "hash">) =>
  ["v1", String(r.seq), r.user_id, r.tipo, r.entidade_id ?? "", instanteCanonico(r.created_at), r.hash_anterior ?? "GENESIS", r.carga_texto].join("|");

export async function sha256Texto(t: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type ResultadoVerificacao = { ok: true; total: number; ultimoHash: string | null } | { ok: false; seq: number; motivo: string; total: number };

/** Detecta alteração de conteúdo, remoção, inserção no meio e reordenação. Não detecta truncamento do FIM sem uma âncora externa. */
export async function verificarCadeia(registros: readonly RegistroLivro[], ancora?: { seq: number; hash: string }): Promise<ResultadoVerificacao> {
  const rs = [...registros].sort((a, b) => a.seq - b.seq);
  let anterior: string | null = null;
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i]!;
    if (r.seq !== i + 1) return { ok: false, seq: r.seq, motivo: `sequência com lacuna (esperado ${i + 1})`, total: i + 1 };
    if (r.hash_anterior !== anterior) return { ok: false, seq: r.seq, motivo: "hash_anterior não aponta para o registro anterior", total: i + 1 };
    if ((await sha256Texto(textoCanonico(r))) !== r.hash) return { ok: false, seq: r.seq, motivo: "conteúdo não confere com o hash", total: i + 1 };
    anterior = r.hash;
  }
  if (ancora) {
    const a = rs.find((r) => r.seq === ancora.seq);
    if (!a) return { ok: false, seq: ancora.seq, motivo: "registros ausentes após a âncora externa (truncamento)", total: rs.length };
    if (a.hash !== ancora.hash) return { ok: false, seq: ancora.seq, motivo: "hash diferente da âncora externa", total: rs.length };
  }
  return { ok: true, total: rs.length, ultimoHash: anterior };
}
