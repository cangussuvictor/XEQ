import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { cancelarEnvio, conferirDocumentos, lerConta, registrarEnvio, type Dependencias } from "@/modules/document-management/application/casos-de-uso";
import type { ConferenciaDocumental, RepositorioEnvios } from "@/modules/document-management/application/ports";
import { podeReservar } from "@/modules/document-management/domain/processamento";
import { planejarEnvio } from "@/modules/document-management/domain/envio";
import { erro, ErroAplicacao } from "@/modules/shared/erros";
import type { AnaliseConta } from "@/lib/upload-conta";

const AGORA = new Date("2026-11-30T12:00:00Z");
const U = "11111111-1111-1111-1111-111111111111";
const C = "22222222-2222-2222-2222-222222222222";
const analiseVazia = (itens: AnaliseConta["itens"] = [], total: number | null = null): AnaliseConta =>
  ({ numeroConta: "", paciente: "", convenio: "", procedimento: "", totalCobrado: total, resumo: "", itens, alertas: [] });
const item = (descricao: string, valorTotal: number) => ({ descricao, categoria: "MAT", quantidade: 1, unidade: "UN", valorUnitario: valorTotal, valorTotal, pagina: null });

function cenario(opts: { status?: string; atualizadoEm?: Date; arquivos?: number; falharIA?: ErroAplicacao } = {}) {
  const estado = { status: opts.status ?? "enviado", atualizadoEm: opts.atualizadoEm ?? AGORA, analise: null as AnaliseConta | null, erro: null as string | null, conferencia: null as ConferenciaDocumental | null, existe: true, registrado: [] as unknown[], token: null as string | null };
  let tokens = 0;
  const arquivos = Array.from({ length: opts.arquivos ?? 2 }, (_, i) => ({ nome: `f${i + 1}.jpg`, caminho: `${U}/${C}/0${i + 1}`, mime: "image/jpeg" }));
  let chamadasIA = 0;
  const envios: RepositorioEnvios = {
    buscar: async () => (estado.existe ? { id: C, status: estado.status, atualizadoEm: estado.atualizadoEm } : null),
    listarArquivos: async () => arquivos,
    registrar: async (_id, a) => { estado.registrado = a; },
    excluir: async () => { estado.existe = false; },
    reservarLeitura: async (_id, agora) => {
      if (!podeReservar(estado.status, estado.atualizadoEm, agora)) return null;
      estado.status = "processando"; estado.atualizadoEm = agora; estado.token = `t${++tokens}`; return estado.token;
    },
    concluirLeitura: async (_id, t, a) => { if (t !== estado.token) throw erro("EM_PROCESSAMENTO"); estado.status = "concluida"; estado.analise = a; },
    registrarFalha: async (_id, t, m) => { if (t !== estado.token) return; estado.status = "erro"; estado.erro = m; },
    salvarConferencia: async (_id, c) => { estado.conferencia = c; },
  };
  const d: Dependencias = {
    envios, agora: () => AGORA,
    armazenamento: { baixarComoDataUrl: async (a) => `data:${a.mime};base64,${a.nome}` },
    ia: {
      modelo: "modelo-teste", versaoPrompt: "p1",
      lerParteConta: async (p) => { chamadasIA++; if (opts.falharIA) throw opts.falharIA; return analiseVazia(p.arquivos.map((a) => item(a.nome, 10)), p.indice === p.total - 1 ? 99 : null); },
      lerParteDocumentos: async () => ({ paciente: "", convenio: "", procedimento: "", documentos: [], falhasObservadas: [], registros: [
        { documento: "OPME", item: "CLIP HEMOLOK", tipoItem: "OPME", quantidade: 2, unidade: "", valorUnitario: null, lote: "", serie: "", registroAnvisa: "" },
        { documento: "Descrição cirúrgica", item: "APENDICECTOMIA", tipoItem: "Procedimento", quantidade: 1, unidade: "", valorUnitario: null, lote: "", serie: "", registroAnvisa: "" },
      ] }),
    },
  };
  return { d, estado, chamadasIA: () => chamadasIA };
}

const codigo = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof ErroAplicacao ? e.codigo : "outro"; } };

describe("registrar envio", () => {
  it("planeja caminhos na pasta do usuário e do envio, ordem a partir de 1", async () => {
    const { d, estado } = cenario();
    const r = await registrarEnvio(d, { usuarioId: U, contaId: C, arquivos: [{ nome: "Conta pág 1.jpg", mime: "image/jpeg", tamanho: 100 }, { nome: "b.pdf", mime: "application/pdf", tamanho: 5 }] });
    expect(r.arquivos.map((a) => a.caminho)).toEqual([`${U}/${C}/01-Conta_pag_1.jpg`, `${U}/${C}/02-b.pdf`]);
    expect(estado.registrado).toHaveLength(2);
  });
  it("rejeita tipo inválido sem gravar nada", async () => {
    const { d, estado } = cenario();
    expect(await codigo(registrarEnvio(d, { usuarioId: U, contaId: C, arquivos: [{ nome: "a.exe", mime: "application/x-msdownload", tamanho: 5 }] }))).toBe("VALIDACAO");
    expect(estado.registrado).toHaveLength(0);
  });
  it("mais de 100 arquivos é inválido", () => {
    expect(typeof planejarEnvio(U, C, Array.from({ length: 101 }, () => ({ nome: "a.jpg", mime: "image/jpeg", tamanho: 1 })))).toBe("string");
  });
  it("cancelar envio inexistente devolve NAO_ENCONTRADO", async () => {
    const { d, estado } = cenario(); estado.existe = false;
    expect(await codigo(cancelarEnvio(d, { contaId: C }))).toBe("NAO_ENCONTRADO");
  });
});

describe("ler conta", () => {
  it("lê em partes, consolida e conclui com o total do último lote", async () => {
    const { d, estado } = cenario({ arquivos: 4 });
    const a = await lerConta(d, { contaId: C });
    expect(a.itens).toHaveLength(4);
    expect(a.totalCobrado).toBe(99);
    expect(estado.status).toBe("concluida");
  });
  it("leitura ativa recente bloqueia nova leitura (sem chamar a IA)", async () => {
    const s = cenario({ status: "processando", atualizadoEm: new Date(AGORA.getTime() - 60_000) });
    expect(await codigo(lerConta(s.d, { contaId: C }))).toBe("EM_PROCESSAMENTO");
    expect(s.chamadasIA()).toBe(0);
  });
  it("leitura parada há mais de 10 minutos pode ser retomada", async () => {
    const s = cenario({ status: "processando", atualizadoEm: new Date(AGORA.getTime() - 11 * 60_000) });
    expect(await codigo(lerConta(s.d, { contaId: C }))).toBe("ok");
  });
  it("falha da IA marca erro com mensagem segura e mantém o envio", async () => {
    const s = cenario({ falharIA: erro("CREDITOS_IA") });
    expect(await codigo(lerConta(s.d, { contaId: C }))).toBe("CREDITOS_IA");
    expect(s.estado.status).toBe("erro");
    expect(s.estado.erro).toContain("Créditos de IA esgotados");
    expect(s.estado.existe).toBe(true);
  });
  it("envio de outro usuário (invisível pela RLS) é NAO_ENCONTRADO", async () => {
    const s = cenario(); s.estado.existe = false;
    expect(await codigo(lerConta(s.d, { contaId: C }))).toBe("NAO_ENCONTRADO");
  });
});

describe("conferir documentos", () => {
  it("calcula falhas no servidor e grava versões de modelo, prompt e regras", async () => {
    const { d, estado } = cenario();
    const c = await conferirDocumentos(d, { contaId: C });
    expect(c.modelo).toBe("modelo-teste");
    expect(c.versaoPrompt).toBe("p1");
    expect(c.versaoRegras).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(c.resultado.falhas.map((f) => f.mensagem)).toContain("OPME registra 2, mas Descrição cirúrgica não registra o item");
    expect(estado.conferencia).toEqual(c);
  });
});

describe("autorização no servidor", () => {
  it("toda server function em src/lib exige sessão (requireSupabaseAuth)", () => {
    for (const f of readdirSync("src/lib").filter((n) => n.endsWith(".functions.ts"))) {
      const src = readFileSync(`src/lib/${f}`, "utf8");
      const fns = src.split("createServerFn(").length - 1;
      const auth = src.split(".middleware([requireSupabaseAuth])").length - 1;
      expect({ arquivo: f, semAuth: fns - auth }).toEqual({ arquivo: f, semAuth: 0 });
    }
  });
});
