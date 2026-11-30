import { consolidarLeituras, dividirEmLotes, type AnaliseConta } from "@/lib/upload-conta";
import { auditarDocumentos, juntarLeituras, VERSAO_REGRAS, type LeituraDocumental, type TabelaPrecos } from "@/lib/auditoria-documental";
import { gerarAlertas } from "@/lib/alertas";
import { avaliarQualidade } from "@/modules/ai-processing/domain/qualidade";
import { TIPOS_CONTA, TAMANHO_MAXIMO_CONTA, MAXIMO_ARQUIVOS_CONTA } from "@/lib/upload-conta";
import { erro } from "@/modules/shared/erros";
import { erroConteudo } from "@/modules/shared/assinatura-arquivo";
import { arredondarCentavos } from "@/modules/shared/dinheiro";
import type { LeitorIA, ParteParaLeitura } from "@/modules/document-management/application/ports";
import {
  arquivosUnicos, atrasoRetry, chaveAchado, chaveExecucao, classificarFalha, ETAPAS, planejarEtapa, proximaEtapa,
  type Etapa, type TarefaPlanejada,
} from "../domain/pipeline";
import { mapaDocumentos, proveniencia, registrosDoItem } from "../domain/proveniencia";
import type { Achado, ArquivoConta, EfeitoConta, FilaPipeline, FonteArquivos, TarefaReivindicada } from "./ports";

export interface DependenciasPipeline {
  fila: FilaPipeline;
  arquivos: FonteArquivos;
  ia: LeitorIA;
  validarAnalise: (x: unknown) => AnaliseConta;
  validarLeitura: (x: unknown) => LeituraDocumental;
  sha256: (b: Uint8Array) => Promise<string>;
  agora: () => number;
  aleatorio?: () => number;
  log?: (evento: Record<string, unknown>) => void;
  /** Preços unitários das outras contas já analisadas do mesmo dono (Brasíndice impresso). */
  precosReferencia?: (excetoContaId: string) => Promise<TabelaPrecos>;
}

/**
 * Iniciar processamento. Idempotente: a mesma conta com os mesmos arquivos e versões devolve a execução existente.
 * Pré: conta do usuário (checado no banco). Efeito: execução + 1ª tarefa numa transação.
 */
export async function iniciarProcessamento(d: Pick<DependenciasPipeline, "fila" | "arquivos" | "ia">, contaId: string) {
  const arquivos = await d.arquivos.listar(contaId);
  if (arquivos.length === 0) throw erro("NAO_ENCONTRADO", "Este envio não tem arquivos.");
  const versoes = { modelo: d.ia.modelo, prompt: d.ia.versaoPrompt, regras: VERSAO_REGRAS };
  return d.fila.iniciar(contaId, chaveExecucao(contaId, arquivos, versoes), versoes, planejarEtapa("validacao"));
}

type Resultados = { etapa: Etapa; parte: number; resultado: unknown }[];
interface Saida { resultado: unknown; proximas: TarefaPlanejada[]; achados?: Achado[]; efeito?: EfeitoConta | null }
interface ResultadoArmazenamento { arquivos: { ordem: number; sha256: string }[]; duplicados: { ordem: number; igualA: number }[]; lotes: number[][] }

const de = <T>(rs: Resultados, etapa: Etapa, parte = 0): T => {
  const r = rs.find((x) => x.etapa === etapa && x.parte === parte);
  if (!r) throw erro("VALIDACAO", `Resultado da etapa ${etapa} não encontrado.`);
  return r.resultado as T;
};
const todas = <T>(rs: Resultados, etapa: Etapa) => rs.filter((x) => x.etapa === etapa).sort((a, b) => a.parte - b.parte).map((x) => x.resultado as T);

const base64 = (b: Uint8Array) => Buffer.from(b).toString("base64");

async function parteParaLeitura(d: DependenciasPipeline, arquivos: ArquivoConta[], arm: ResultadoArmazenamento, parte: number): Promise<ParteParaLeitura> {
  const ordens = arm.lotes[parte];
  if (!ordens) throw erro("VALIDACAO", `Lote ${parte + 1} inexistente.`);
  const lote = ordens.map((o) => arquivos.find((a) => a.ordem === o)!);
  const baixados = [];
  for (const a of lote) {
    try { baixados.push({ nome: a.nome, mime: a.mime, dataUrl: `data:${a.mime};base64,${base64(await d.arquivos.baixar(a))}` }); }
    catch (e) { throw erro("FALHA_ARMAZENAMENTO", `Não foi possível abrir o arquivo ${a.nome}.`, e); }
  }
  const unicosAntes = arm.lotes.slice(0, parte).reduce((s, l) => s + l.length, 0);
  return { indice: parte, total: arm.lotes.length, primeiroArquivo: unicosAntes + 1, totalArquivos: arm.arquivos.length - arm.duplicados.length, arquivos: baixados };
}

/** Executa UMA etapa. Pura em relação à fila: lê resultados anteriores persistidos e devolve o que deve ser persistido. */
export async function executarEtapa(d: DependenciasPipeline, contaId: string, t: Pick<TarefaReivindicada, "etapa" | "parte" | "execucaoId">): Promise<Saida> {
  const rs = t.etapa === "validacao" ? [] : await d.fila.resultados(t.execucaoId);
  const lotes = () => de<ResultadoArmazenamento>(rs, "armazenamento").lotes.length;
  switch (t.etapa) {
    case "validacao": {
      const arquivos = await d.arquivos.listar(contaId);
      if (arquivos.length < 1 || arquivos.length > MAXIMO_ARQUIVOS_CONTA) throw erro("VALIDACAO", "Quantidade de arquivos inválida.");
      arquivos.forEach((a, i) => {
        if (a.ordem !== i + 1) throw erro("VALIDACAO", "Ordem dos arquivos inconsistente.");
        if (!(TIPOS_CONTA as readonly string[]).includes(a.mime)) throw erro("VALIDACAO", `Tipo de arquivo não aceito: ${a.nome}.`);
        if (a.tamanho <= 0 || a.tamanho > TAMANHO_MAXIMO_CONTA) throw erro("VALIDACAO", `Tamanho inválido: ${a.nome}.`);
      });
      return { resultado: { arquivos: arquivos.length }, proximas: planejarEtapa("armazenamento") };
    }
    case "armazenamento": {
      const arquivos = await d.arquivos.listar(contaId);
      const comHash: { ordem: number; sha256: string }[] = [];
      for (const a of arquivos) {
        let bytes: Uint8Array;
        try { bytes = await d.arquivos.baixar(a); } catch (e) { throw erro("FALHA_ARMAZENAMENTO", `Arquivo ${a.nome} não está no armazenamento.`, e); }
        if (bytes.byteLength !== a.tamanho) throw erro("VALIDACAO", `Arquivo ${a.nome} incompleto no armazenamento (${bytes.byteLength} de ${a.tamanho} bytes).`);
        const conteudoInvalido = erroConteudo(bytes, a.mime);
        if (conteudoInvalido) throw erro("VALIDACAO", `Arquivo ${a.nome} recusado: ${conteudoInvalido}.`);
        const sha256 = await d.sha256(bytes);
        await d.arquivos.gravarHash(contaId, a.ordem, sha256); // idempotente: mesmo conteúdo, mesmo hash
        comHash.push({ ordem: a.ordem, sha256 });
      }
      const { unicos, duplicados } = arquivosUnicos(comHash);
      const r: ResultadoArmazenamento = { arquivos: comHash, duplicados, lotes: dividirEmLotes(unicos.map((u) => u.ordem)) };
      const achados: Achado[] = duplicados.map((x) => ({
        chave: chaveAchado("armazenamento", "duplicado", x.ordem), regra: "documento.duplicado", gravidade: "baixa",
        proveniencia: { documentos: comHash.filter((h) => h.ordem === x.ordem || h.ordem === x.igualA) },
        titulo: `Arquivo ${x.ordem} repetido`, detalhe: `Mesmo conteúdo do arquivo ${x.igualA}; lido uma vez só.`, valor: null,
      }));
      return { resultado: r, proximas: proximaEtapa("armazenamento", r.lotes.length), achados };
    }
    case "identificacao":
    case "extracao": {
      const arm = de<ResultadoArmazenamento>(rs, "armazenamento");
      const parte = await parteParaLeitura(d, await d.arquivos.listar(contaId), arm, t.parte);
      const ctx = { contaId, execucaoId: t.execucaoId, etapa: t.etapa, parte: t.parte };
      const resultado = t.etapa === "identificacao" ? await d.ia.lerParteDocumentos(parte, ctx) : await d.ia.lerParteConta(parte, ctx);
      return { resultado, proximas: proximaEtapa(t.etapa, arm.lotes.length) };
    }
    case "validacao_schema": {
      const n = lotes();
      const ext = todas<unknown>(rs, "extracao"); const idt = todas<unknown>(rs, "identificacao");
      if (ext.length !== n || idt.length !== n) throw erro("VALIDACAO", "Há lotes sem resultado salvo.");
      try { ext.forEach(d.validarAnalise); idt.forEach(d.validarLeitura); }
      catch (e) { throw erro("VALIDACAO", "Uma leitura salva está fora do formato esperado. Reprocesse a leitura.", e); }
      return { resultado: { lotes: n, valido: true }, proximas: proximaEtapa("validacao_schema", n) };
    }
    case "normalizacao": {
      const ext = todas<AnaliseConta>(rs, "extracao").map(d.validarAnalise);
      const bruta = ext.length === 1 ? ext[0]! : consolidarLeituras(ext);
      const m = (v: number | null) => (v === null ? null : arredondarCentavos(v));
      const analise: AnaliseConta = { ...bruta, totalCobrado: m(bruta.totalCobrado), itens: bruta.itens.map((i) => ({ ...i, valorUnitario: i.valorUnitario, valorTotal: m(i.valorTotal) })) };
      const leitura = juntarLeituras(todas<LeituraDocumental>(rs, "identificacao").map(d.validarLeitura));
      const arm = de<ResultadoArmazenamento>(rs, "armazenamento");
      // Confiança empírica (evidência, aritmética, injeção) — nunca a declarada pelo modelo. Baixa confiança vai para revisão humana.
      const qualidade = avaliarQualidade(analise, leitura, arm.arquivos.length - arm.duplicados.length);
      const doc = mapaDocumentos(arm);
      const achados: Achado[] = [
        ...qualidade.sinaisInjecao.map((t) => ({ chave: chaveAchado("normalizacao", "injecao", t), regra: "ia.injecao-detectada", gravidade: "alta" as const,
          proveniencia: proveniencia(doc, [...analise.itens, ...leitura.registros].filter((x) => x.evidencia?.trecho.startsWith(t.slice(0, 60)))),
          titulo: "Documento com instrução suspeita", detalhe: `Texto que tenta instruir a IA foi ignorado e precisa de revisão: “${t}”`, valor: null })),
        ...[...qualidade.itens.map((a) => ({ a, onde: "conta" })), ...qualidade.registros.map((a) => ({ a, onde: "prontuário" }))]
          .filter(({ a }) => a.nivel === "baixa")
          .map(({ a, onde }) => ({ chave: chaveAchado("normalizacao", onde, a.indice), regra: "ia.baixa-confianca", gravidade: "baixa" as const,
            proveniencia: proveniencia(doc, [onde === "conta" ? analise.itens[a.indice]! : leitura.registros[a.indice]!], { score: a.score, motivos: a.motivos }),
            titulo: `Conferir leitura: ${a.nome}`, detalhe: `Baixa confiança na leitura (${onde}): ${a.motivos.join("; ")}.`, valor: null })),
      ];
      return { resultado: { analise, leitura, qualidade }, proximas: proximaEtapa("normalizacao", lotes()), achados };
    }
    case "reconciliacao": {
      const { analise } = de<{ analise: AnaliseConta }>(rs, "normalizacao");
      const doc = mapaDocumentos(de<ResultadoArmazenamento>(rs, "armazenamento"));
      const alertas = gerarAlertas(analise);
      const achados: Achado[] = alertas.map((a) => ({
        chave: chaveAchado("reconciliacao", a.titulo, a.detalhe), regra: a.regra, gravidade: a.gravidade, titulo: a.titulo, detalhe: a.detalhe,
        proveniencia: proveniencia(doc, analise.itens.filter((i) => a.titulo.endsWith(`: ${i.descricao}`)), { totalCobrado: analise.totalCobrado }),
        valor: a.valor === null ? null : arredondarCentavos(Math.abs(a.valor)),
      }));
      return { resultado: { alertas: alertas.length }, proximas: proximaEtapa("reconciliacao", lotes()), achados };
    }
    case "auditoria": {
      const { analise, leitura } = de<{ analise: AnaliseConta; leitura: LeituraDocumental }>(rs, "normalizacao");
      const precos = d.precosReferencia ? await d.precosReferencia(contaId) : {};
      const resultado = auditarDocumentos(leitura, precos);
      const conferencia = {
        versao: 1 as const, modelo: d.ia.modelo, versaoPrompt: d.ia.versaoPrompt, versaoRegras: VERSAO_REGRAS,
        em: new Date(d.agora()).toISOString(), leitura, resultado,
      };
      const doc = mapaDocumentos(de<ResultadoArmazenamento>(rs, "armazenamento"));
      const achados: Achado[] = resultado.falhas.map((f) => ({
        chave: chaveAchado("auditoria", f.item, f.mensagem), regra: f.regra, gravidade: f.gravidade, titulo: f.item, detalhe: f.mensagem, valor: null,
        proveniencia: proveniencia(doc, registrosDoItem(leitura.registros, f.item),
          { quantidades: resultado.itens.find((i) => i.item === f.item)?.qtd ?? null }),
      }));
      const efeito: EfeitoConta = {
        analise, auditoria_documental: conferencia, total_cobrado: analise.totalCobrado,
        numero_conta: analise.numeroConta, paciente: analise.paciente, convenio: analise.convenio, procedimento: analise.procedimento,
      };
      return { resultado: { falhas: resultado.falhas.length, totalALancar: resultado.totalALancar }, proximas: [], achados, efeito };
    }
  }
}

export interface ResumoRodada { executadas: number; concluidas: number; retries: number; mortas: number; obsoletas: number; parou: "sem_tarefas" | "orcamento" }

/**
 * Worker: consome tarefas da execução até acabar o orçamento de tempo.
 * At-least-once: a mesma tarefa pode rodar de novo (lease expirado); a conclusão é cercada pelo token
 * e todos os efeitos são idempotentes (ON CONFLICT DO NOTHING, hash determinístico, UPDATE por chave).
 */
export async function processarExecucao(d: DependenciasPipeline, execucaoId: string, orcamentoMs: number): Promise<ResumoRodada> {
  const inicio = d.agora();
  const contaId = await d.fila.contaDaExecucao(execucaoId);
  const r: ResumoRodada = { executadas: 0, concluidas: 0, retries: 0, mortas: 0, obsoletas: 0, parou: "sem_tarefas" };
  while (true) {
    if (d.agora() - inicio >= orcamentoMs) { r.parou = "orcamento"; break; }
    const t = await d.fila.reivindicar(execucaoId);
    if (!t) break;
    r.executadas++;
    const t0 = d.agora();
    const timeoutMs = ETAPAS.find((e) => e.etapa === t.etapa)!.timeoutSegundos * 1000;
    try {
      const s = await executarEtapa(d, contaId, t);
      if (d.agora() - t0 > timeoutMs) throw Object.assign(erro("FALHA_IA", `Etapa ${t.etapa} passou do tempo limite.`), { tipoForcado: "timeout" as const });
      const c = await d.fila.concluir(t, s.resultado, s.proximas, s.achados ?? [], s.efeito ?? null);
      if (c === "ok") r.concluidas++; else r.obsoletas++;
      d.log?.({ evento: "tarefa", etapa: t.etapa, parte: t.parte, tentativa: t.tentativas, resultado: c, ms: d.agora() - t0 });
    } catch (e) {
      const tipo = (e as { tipoForcado?: "timeout" }).tipoForcado ?? classificarFalha(e);
      const msg = e instanceof Error ? e.message : "Falha desconhecida";
      const f = await d.fila.falhar(t, msg, tipo, atrasoRetry(t.tentativas, d.aleatorio));
      if (f === "retry") r.retries++; else if (f === "morta") r.mortas++; else r.obsoletas++;
      d.log?.({ evento: "tarefa_falhou", etapa: t.etapa, parte: t.parte, tentativa: t.tentativas, tipo, resultado: f });
      if (tipo === "permanente" && f === "morta") break;
    }
  }
  return r;
}
