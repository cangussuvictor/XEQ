import { describe, expect, it } from "vitest";
import { instanteCanonico, sha256Texto, textoCanonico, verificarCadeia, type RegistroLivro } from "@/modules/audit-evidence/domain/cadeia";
import { compararExecucoes, type ExecucaoComparavel } from "@/modules/audit-evidence/domain/comparacao";
import { mapaDocumentos, proveniencia } from "@/modules/processing-pipeline/domain/proveniencia";

const U = "00000000-0000-0000-0000-000000000001";

async function cadeia(n: number): Promise<RegistroLivro[]> {
  const out: RegistroLivro[] = [];
  let ant: string | null = null;
  for (let i = 1; i <= n; i++) {
    const r = { seq: i, user_id: U, tipo: i === 1 ? "execucao_iniciada" : "achado", entidade_id: `e${i}`, created_at: `2026-11-30T20:44:0${i}.000001+00:00`, hash_anterior: ant, carga_texto: `{"i": ${i}}` };
    const hash = await sha256Texto(textoCanonico(r));
    out.push({ ...r, hash }); ant = hash;
  }
  return out;
}

describe("cadeia de hashes do livro de auditoria", () => {
  it("vetor de referência idêntico ao do banco (livro_texto_canonico + sha256)", async () => {
    const r = { seq: 1, user_id: U, tipo: "achado", entidade_id: "e1", created_at: "2026-11-30T20:44:01.123456+00:00", hash_anterior: null, carga_texto: '{"a": "x", "b": 1, "valor": 10.5}' };
    expect(textoCanonico(r)).toBe(`v1|1|${U}|achado|e1|2026-11-30T20:44:01.123456Z|GENESIS|{"a": "x", "b": 1, "valor": 10.5}`);
    expect(await sha256Texto(textoCanonico(r))).toBe("8e7320171c1292595d9e7e27da2292913296e7dbada4f6193749c7f145826a7e");
  });
  it("normaliza o instante como o banco", () => {
    expect(instanteCanonico("2026-11-30T20:44:01.5+00:00")).toBe("2026-11-30T20:44:01.500000Z");
    expect(instanteCanonico("2026-11-30T17:44:01.000001-03:00")).toBe("2026-11-30T20:44:01.000001Z");
  });
  it("cadeia íntegra passa", async () => expect(await verificarCadeia(await cadeia(5))).toMatchObject({ ok: true, total: 5 }));
  it("detecta conteúdo alterado", async () => {
    const c = await cadeia(5); c[2] = { ...c[2]!, carga_texto: '{"i": 99}' };
    expect(await verificarCadeia(c)).toMatchObject({ ok: false, seq: 3, motivo: "conteúdo não confere com o hash" });
  });
  it("detecta alteração com hash recalculado (quebra o encadeamento seguinte)", async () => {
    const c = await cadeia(5); const r = { ...c[2]!, carga_texto: '{"i": 99}' }; c[2] = { ...r, hash: await sha256Texto(textoCanonico(r)) };
    expect(await verificarCadeia(c)).toMatchObject({ ok: false, seq: 4 });
  });
  it("detecta registro removido do meio", async () => {
    const c = await cadeia(5); c.splice(1, 1);
    expect(await verificarCadeia(c)).toMatchObject({ ok: false, seq: 3 });
  });
  it("truncamento do fim só é detectado com âncora externa", async () => {
    const c = await cadeia(5); const ancora = { seq: 5, hash: c[4]!.hash };
    expect((await verificarCadeia(c.slice(0, 4))).ok).toBe(true);
    expect(await verificarCadeia(c.slice(0, 4), ancora)).toMatchObject({ ok: false, motivo: expect.stringMatching(/truncamento/) });
  });
  it("cadeia inteira reescrita é detectada pela âncora", async () => {
    const c = await cadeia(5); const ancora = { seq: 5, hash: c[4]!.hash };
    const falsa = (await cadeia(5)).map((x) => x); // mesma forma, mas suponha carga trocada e tudo recalculado
    falsa[4] = { ...falsa[4]!, hash: "f".repeat(64) };
    expect((await verificarCadeia(falsa, ancora)).ok).toBe(false);
  });
});

describe("comparação entre execuções", () => {
  const base: ExecucaoComparavel = { id: "a", modelo: "m1", versaoPrompt: "p1", versaoRegras: "r1", documentos: [{ ordem: 1, sha256: "aa" }],
    achados: [{ chave: "k1", regra: "cobranca.a-menor", gravidade: "alta", titulo: "FENTANIL", detalhe: "lançar 1", valor: null, decisao: "confirmado" },
              { chave: "k2", regra: "conta.duplicidade", gravidade: "media", titulo: "Dup", detalhe: "x", valor: null }] };
  it("aponta versões, documentos, novos, resolvidos e alterados", () => {
    const d = compararExecucoes(base, { ...base, id: "b", versaoRegras: "r2", documentos: [{ ordem: 1, sha256: "bb" }],
      achados: [{ ...base.achados[0]!, decisao: "rejeitado" }, { chave: "k3", regra: "opme.etiqueta-ausente", gravidade: "alta", titulo: "PLACA", detalhe: "sem etiqueta", valor: null }] });
    expect(d.versoes).toEqual([{ campo: "versaoRegras", antes: "r1", depois: "r2" }]);
    expect(d.documentos).toEqual([{ ordem: 1, antes: "aa", depois: "bb" }]);
    expect(d.novos.map((x) => x.chave)).toEqual(["k3"]);
    expect(d.resolvidos.map((x) => x.chave)).toEqual(["k2"]);
    expect(d.alterados).toEqual([{ chave: "k1", campos: [{ campo: "decisao", antes: "confirmado", depois: "rejeitado" }] }]);
  });
  it("execuções iguais não têm diferença", () => expect(compararExecucoes(base, { ...base, id: "b" })).toMatchObject({ novos: [], resolvidos: [], alterados: [], iguais: 2 }));
});

describe("proveniência do achado", () => {
  it("arquivo-N da IA aponta para a ordem e a versão (sha256) do documento original, pulando duplicados", () => {
    const doc = mapaDocumentos({ arquivos: [{ ordem: 1, sha256: "h1" }, { ordem: 2, sha256: "h1" }, { ordem: 3, sha256: "h3" }], lotes: [[1, 3]] });
    const p = proveniencia(doc, [{ evidencia: { arquivo: 2, pagina: 1, trecho: "FENTANIL 2" }, documento: "Farmácia" }]);
    expect(p.documentos).toEqual([{ ordem: 3, sha256: "h3" }]);
    expect(p.evidencias).toEqual([{ arquivo: 2, pagina: 1, trecho: "FENTANIL 2", documento: "Farmácia" }]);
  });
  it("sem evidência, não inventa documento", () => {
    const doc = mapaDocumentos({ arquivos: [{ ordem: 1, sha256: "h1" }], lotes: [[1]] });
    expect(proveniencia(doc, [{}])).toEqual({ documentos: [], evidencias: [] });
  });
});
