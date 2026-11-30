import { normalizarErro } from "./erros";

/**
 * Fronteira de server function: executa o caso de uso, registra a falha em log estruturado
 * (só no servidor) e devolve ao cliente apenas a mensagem segura.
 */
export async function executarNaFronteira<T>(operacao: string, contexto: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const inicio = Date.now();
  try {
    const r = await fn();
    console.info(JSON.stringify({ evento: "operacao_ok", operacao, ...contexto, ms: Date.now() - inicio }));
    return r;
  } catch (e) {
    const n = normalizarErro(e);
    const causa = n.causa instanceof Error ? n.causa.message : n.causa === undefined ? undefined : String(n.causa);
    console.error(JSON.stringify({ evento: "operacao_falhou", operacao, ...contexto, codigo: n.codigo, causa, ms: Date.now() - inicio }));
    throw new Error(n.message);
  }
}
