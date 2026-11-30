import { describe, expect, it } from "vitest";
import { executarEtapa, processarExecucao, iniciarProcessamento, type DependenciasPipeline } from "@/modules/processing-pipeline/application/processar";
import type { Achado, EfeitoConta, FilaPipeline, TarefaReivindicada } from "@/modules/processing-pipeline/application/ports";
import { atrasoRetry, classificarFalha, chaveExecucao, arquivosUnicos, type TarefaPlanejada } from "@/modules/processing-pipeline/domain/pipeline";
import { erro } from "@/modules/shared/erros";
import type { AnaliseConta } from "@/lib/upload-conta";
import type { LeituraDocumental } from "@/lib/auditoria-documental";

/** Fila em memória com a MESMA semântica das funções SQL: lease + token (fencing), retry, dead-letter, etapa seguinte só quando a atual fecha. */
function filaMemoria(relogio: { t: number }) {
  type T = TarefaPlanejada & { id: string; status: string; tentativas: number; lease?: string | undefined; leaseAte?: number; disponivel: number; resultado?: unknown; tipo?: string };
  const tarefas: T[] = []; const achados = new Map<string, Achado>(); let execStatus = "em_andamento"; let efeito: EfeitoConta | null = null;
  const execs = new Map<string, string>(); let seq = 0;
  const fila: FilaPipeline = {
    async iniciar(_c, chave, _v, ts) {
      const ja = execs.get(chave); if (ja) return { execucaoId: ja, nova: false };
      execs.set(chave, "E1"); ts.forEach((x) => tarefas.push({ ...x, id: `t${++seq}`, status: "pendente", tentativas: 0, disponivel: 0 }));
      return { execucaoId: "E1", nova: true };
    },
    async reivindicar() {
      if (execStatus !== "em_andamento") return null;
      const t = tarefas.filter((x) => (["pendente", "falhou"].includes(x.status) && x.disponivel <= relogio.t) || (x.status === "executando" && x.leaseAte! < relogio.t))
        .sort((a, b) => a.ordem - b.ordem || a.parte - b.parte)[0];
      if (!t) return null;
      if (t.tentativas >= t.max_tentativas) { t.status = "morta"; execStatus = "falhou"; return null; }
      t.status = "executando"; t.tentativas++; t.lease = `L${++seq}`; t.leaseAte = relogio.t + t.timeout_segundos * 1000;
      return { id: t.id, execucaoId: "E1", etapa: t.etapa, parte: t.parte, tentativas: t.tentativas, maxTentativas: t.max_tentativas, leaseToken: t.lease };
    },
    async concluir(r: TarefaReivindicada, resultado, proximas, novos, ef) {
      const t = tarefas.find((x) => x.id === r.id)!;
      if (t.status !== "executando" || t.lease !== r.leaseToken) return "obsoleta";
      if (t.leaseAte! < relogio.t) { t.status = t.tentativas < t.max_tentativas ? "falhou" : "morta"; t.lease = undefined; return "obsoleta"; }
      t.status = "concluida"; t.resultado = resultado; t.lease = undefined;
      for (const a of novos) if (!achados.has(a.chave)) achados.set(a.chave, a);
      if (ef) efeito = ef;
      if (tarefas.filter((x) => x.ordem === t.ordem).every((x) => x.status === "concluida")) {
        if (proximas.length) proximas.forEach((p) => { if (!tarefas.some((x) => x.etapa === p.etapa && x.parte === p.parte)) tarefas.push({ ...p, id: `t${++seq}`, status: "pendente", tentativas: 0, disponivel: 0 }); });
        else execStatus = "aguardando_revisao";
      }
      return "ok";
    },
    async falhar(r, _m, tipo, atraso) {
      const t = tarefas.find((x) => x.id === r.id)!;
      if (t.status !== "executando" || t.lease !== r.leaseToken) return "obsoleta";
      t.lease = undefined; t.tipo = tipo;
      if (tipo !== "permanente" && t.tentativas < t.max_tentativas) { t.status = "falhou"; t.disponivel = relogio.t + atraso; return "retry"; }
      t.status = "morta"; execStatus = "falhou"; return "morta";
    },
    async resultados() { return tarefas.filter((x) => x.status === "concluida").map((x) => ({ etapa: x.etapa, parte: x.parte, resultado: x.resultado })); },
    async contaDaExecucao() { return "C1"; },
  };
  return { fila, tarefas, achados, estado: () => execStatus, efeito: () => efeito };
}

const analise = (descricao: string, total: number | null): AnaliseConta => ({
  numeroConta: "1", paciente: "P", convenio: "X", procedimento: "Y", totalCobrado: total, resumo: "",
  itens: [{ descricao, categoria: "MAT", quantidade: 1, unidade: "UN", valorUnitario: 10, valorTotal: 10, pagina: 1 }], alertas: [],
});
const leitura: LeituraDocumental = { paciente: "P", convenio: "X", procedimento: "Y", documentos: [], falhasObservadas: [], registros: [
  { documento: "OPME", item: "CLIP HEMOLOK", tipoItem: "OPME", quantidade: 2, unidade: "", valorUnitario: null, lote: "", serie: "", registroAnvisa: "" },
] };

function cenario(o: { arquivos?: number; repetidos?: number[]; falhaExtracao?: (parte: number, chamada: number) => Error | null; demoraMs?: number } = {}) {
  const relogio = { t: 0 };
  const f = filaMemoria(relogio);
  const n = o.arquivos ?? 7;
  const arquivos = Array.from({ length: n }, (_, i) => ({ ordem: i + 1, nome: `f${i + 1}.jpg`, caminho: `U/C1/${i + 1}`, mime: "image/jpeg", tamanho: 7 }));
  const chamadas = { extracao: [] as number[], identificacao: [] as number[], downloads: 0 };
  const d: DependenciasPipeline = {
    fila: f.fila,
    arquivos: {
      listar: async () => arquivos,
      baixar: async (a) => { chamadas.downloads++; return new Uint8Array([0xff, 0xd8, 0xff, ...new TextEncoder().encode((o.repetidos ?? []).includes(a.ordem) ? "dup1" : `a${a.ordem}`.padEnd(4, "_"))]); },
      gravarHash: async () => undefined,
    },
    ia: {
      modelo: "m", versaoPrompt: "p",
      lerParteConta: async (p) => {
        chamadas.extracao.push(p.indice);
        relogio.t += o.demoraMs ?? 0;
        const e = o.falhaExtracao?.(p.indice, chamadas.extracao.filter((x) => x === p.indice).length); if (e) throw e;
        return analise(`item lote ${p.indice}`, p.indice === p.total - 1 ? 30.004 : null);
      },
      lerParteDocumentos: async (p) => { chamadas.identificacao.push(p.indice); return leitura; },
    },
    validarAnalise: (x) => x as AnaliseConta, validarLeitura: (x) => x as LeituraDocumental,
    sha256: async (b) => Buffer.from(b).toString("hex").padEnd(64, "0"),
    agora: () => relogio.t, aleatorio: () => 0.5,
  };
  return { d, f, relogio, chamadas };
}

async function rodarAteParar(c: ReturnType<typeof cenario>, maxRodadas = 30) {
  for (let i = 0; i < maxRodadas && c.f.estado() === "em_andamento"; i++) {
    await processarExecucao(c.d, "E1", 60_000);
    c.relogio.t += 120_000; // passa o tempo do backoff
  }
}

describe("esteira de processamento", () => {
  it("percorre todas as etapas, persiste o resultado e para em revisão humana", async () => {
    const c = cenario();
    await iniciarProcessamento(c.d, "C1");
    await rodarAteParar(c);
    expect(c.f.estado()).toBe("aguardando_revisao");
    expect(c.chamadas.extracao.sort()).toEqual([0, 1, 2]); // 7 arquivos = 3 lotes, cada um lido uma vez
    expect(c.f.efeito()?.total_cobrado).toBe(30); // normalização arredonda para centavos
    expect(c.f.tarefas.every((t) => t.status === "concluida")).toBe(true);
  });

  it("início é idempotente: mesma conta, mesmos arquivos e versões = mesma execução", async () => {
    const c = cenario();
    const a = await iniciarProcessamento(c.d, "C1");
    const b = await iniciarProcessamento(c.d, "C1");
    expect(b).toEqual({ execucaoId: a.execucaoId, nova: false });
    expect(c.f.tarefas).toHaveLength(1);
  });

  it("falha transitória num lote repete só aquele lote, com backoff", async () => {
    const c = cenario({ falhaExtracao: (parte, n) => (parte === 1 && n === 1 ? erro("FALHA_IA", undefined, { name: "RateLimitError", httpStatus: 429 }) : null) });
    await iniciarProcessamento(c.d, "C1");
    await rodarAteParar(c);
    expect(c.f.estado()).toBe("aguardando_revisao");
    expect(c.chamadas.extracao.filter((p) => p === 1)).toHaveLength(2);
    expect(c.chamadas.extracao.filter((p) => p !== 1)).toHaveLength(2);
    expect(c.chamadas.identificacao).toHaveLength(3); // etapa anterior não foi repetida
  });

  it("falha permanente vai direto para dead-letter, sem nova tentativa", async () => {
    const c = cenario({ falhaExtracao: () => erro("CREDITOS_IA") });
    await iniciarProcessamento(c.d, "C1");
    await rodarAteParar(c);
    expect(c.f.estado()).toBe("falhou");
    expect(c.f.tarefas.find((t) => t.status === "morta")?.etapa).toBe("extracao");
    expect(c.chamadas.extracao).toHaveLength(1);
  });

  it("falha transitória persistente esgota o limite de tentativas e vai para dead-letter", async () => {
    const c = cenario({ falhaExtracao: (parte) => (parte === 0 ? erro("FALHA_IA", undefined, { name: "NetworkError" }) : null) });
    await iniciarProcessamento(c.d, "C1");
    await rodarAteParar(c);
    expect(c.f.estado()).toBe("falhou");
    expect(c.chamadas.extracao.filter((p) => p === 0)).toHaveLength(3);
  });

  it("etapa que passa do tempo limite é tratada como timeout e tentada de novo", async () => {
    let lento = true;
    const c = cenario({ arquivos: 2 });
    const orig = c.d.ia.lerParteConta;
    c.d.ia = { ...c.d.ia, lerParteConta: async (p) => { if (lento) { lento = false; c.relogio.t += 300_000; } return orig(p); } };
    await iniciarProcessamento(c.d, "C1");
    await rodarAteParar(c);
    expect(c.f.estado()).toBe("aguardando_revisao");
    expect(c.f.tarefas.find((t) => t.etapa === "extracao")?.tentativas).toBe(2);
  });

  it("recupera tarefa interrompida (worker morreu) sem perder nem duplicar dados", async () => {
    const c = cenario({ arquivos: 2 });
    await iniciarProcessamento(c.d, "C1");
    // avança até a extração
    while (!c.f.tarefas.some((t) => t.etapa === "extracao")) {
      const t = (await c.d.fila.reivindicar("E1"))!;
      const s = await executarEtapa(c.d, "C1", t);
      await c.d.fila.concluir(t, s.resultado, s.proximas, s.achados ?? [], s.efeito ?? null);
    }
    const morto = await c.d.fila.reivindicar("E1"); // worker A pega a tarefa e "morre" sem concluir
    expect(morto?.etapa).toBe("extracao");
    expect(await c.d.fila.reivindicar("E1")).toBeNull(); // enquanto o lease vale, ninguém pega
    c.relogio.t += 241_000; // lease expirou
    await rodarAteParar(c);
    expect(c.f.estado()).toBe("aguardando_revisao");
    // o worker A "volta" e tenta gravar um resultado atrasado: descartado pelo token
    expect(await c.d.fila.concluir(morto!, { atrasado: true }, [], [{ chave: "x", regra: "teste", gravidade: "alta", titulo: "dup", detalhe: "", valor: null }], null)).toBe("obsoleta");
    expect(c.f.tarefas.filter((t) => t.etapa === "extracao")).toHaveLength(1);
    expect([...c.f.achados.keys()]).not.toContain("x");
  });

  it("dois workers simultâneos não executam a mesma tarefa duas vezes", async () => {
    const c = cenario({ arquivos: 9 });
    await iniciarProcessamento(c.d, "C1");
    for (let i = 0; i < 20 && c.f.estado() === "em_andamento"; i++)
      await Promise.all([processarExecucao(c.d, "E1", 60_000), processarExecucao(c.d, "E1", 60_000)]);
    expect(c.f.estado()).toBe("aguardando_revisao");
    expect(c.chamadas.extracao.sort()).toEqual([0, 1, 2]);
    expect(c.chamadas.identificacao.sort()).toEqual([0, 1, 2]);
  });

  it("arquivos com o mesmo conteúdo são lidos uma vez só e viram achado", async () => {
    const c = cenario({ arquivos: 4, repetidos: [2, 4] });
    await iniciarProcessamento(c.d, "C1");
    await rodarAteParar(c);
    expect(c.chamadas.extracao).toEqual([0]); // 3 arquivos únicos = 1 lote
    expect([...c.f.achados.values()].filter((a) => a.titulo.includes("repetido"))).toHaveLength(1);
  });
});

describe("regras de retry e classificação", () => {
  it("backoff exponencial com jitter e teto", () => {
    expect(atrasoRetry(1, () => 0.999)).toBeLessThan(2000);
    expect(atrasoRetry(3, () => 0.999)).toBeLessThan(8000);
    expect(atrasoRetry(3, () => 0.999)).toBeGreaterThan(7900);
    expect(atrasoRetry(20, () => 0.999)).toBeLessThanOrEqual(60_000);
    expect(atrasoRetry(3, () => 0)).toBe(0);
  });
  it("separa falhas transitórias de permanentes", () => {
    expect(classificarFalha(erro("FALHA_IA", undefined, { name: "RateLimitError", httpStatus: 429 }))).toBe("transitorio");
    expect(classificarFalha(erro("FALHA_IA", undefined, { httpStatus: 503 }))).toBe("transitorio");
    expect(classificarFalha(erro("FALHA_ARMAZENAMENTO"))).toBe("transitorio");
    expect(classificarFalha(erro("CREDITOS_IA"))).toBe("permanente");
    expect(classificarFalha(erro("FALHA_IA", undefined, { name: "PermissionDeniedError", httpStatus: 403 }))).toBe("permanente");
    expect(classificarFalha(erro("VALIDACAO"))).toBe("permanente");
  });
  it("chave de idempotência muda com arquivos ou versões, não com a ordem de listagem", () => {
    const v = { modelo: "m", prompt: "p", regras: "r" };
    const a = [{ caminho: "u/c/1", tamanho: 1 }, { caminho: "u/c/2", tamanho: 2 }];
    expect(chaveExecucao("c", a, v)).toBe(chaveExecucao("c", [...a].reverse(), v));
    expect(chaveExecucao("c", a, v)).not.toBe(chaveExecucao("c", a, { ...v, prompt: "p2" }));
  });
  it("deduplica por conteúdo mantendo o primeiro", () => {
    expect(arquivosUnicos([{ ordem: 1, sha256: "a" }, { ordem: 2, sha256: "a" }]).duplicados).toEqual([{ ordem: 2, igualA: 1 }]);
  });
});
