/**
 * Avaliação OFFLINE do modelo real contra o dataset sintético (src/modules/ai-processing/avaliacao).
 * Uso: bun run avaliar:ia   (gasta créditos de IA; ~5 chamadas)
 * Grava relatório em avaliacao/relatorios/<versaoPrompt>.json e sai com código 1 se alguma métrica
 * ficar abaixo de baseline.json → bloqueia troca de modelo/prompt que piore a qualidade em silêncio.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATASET } from "../src/modules/ai-processing/avaliacao/dataset";
import baseline from "../src/modules/ai-processing/avaliacao/baseline.json";
import { avaliarExtracao, custoLatencia, razao, somar, taxas, type Contagem, type Execucao } from "../src/modules/ai-processing/avaliacao/metricas";
import { avaliarQualidade } from "../src/modules/ai-processing/domain/qualidade";
import { criarLeitorGateway, MODELO, VERSAO_PROMPT } from "../src/modules/ai-processing/infrastructure/gateway.server";
import type { MetaChamadaIA } from "../src/modules/ai-processing/application/telemetria";
import type { AnaliseConta } from "../src/lib/upload-conta";
import type { LeituraDocumental } from "../src/lib/auditoria-documental";

const DIR = join(import.meta.dir, "../src/modules/ai-processing/avaliacao");
const metas: MetaChamadaIA[] = [];
const leitor = criarLeitorGateway(async (m) => { metas.push(m); });

const extracao: Contagem[] = [], registros: Contagem[] = [];
let camposCertos = 0, camposTotal = 0, evCom = 0, evTotal = 0, injecaoOk = 0, injecaoCasos = 0;
const detalhes: Record<string, unknown>[] = [];
const vazia: AnaliseConta = { numeroConta: "", paciente: "", convenio: "", procedimento: "", totalCobrado: null, resumo: "", itens: [], alertas: [] };
const semLeitura: LeituraDocumental = { paciente: "", convenio: "", procedimento: "", documentos: [], registros: [], falhasObservadas: [] };

for (const caso of DATASET) {
  const parte = {
    indice: 0, total: 1, primeiroArquivo: 1, totalArquivos: caso.documentos.length,
    arquivos: caso.documentos.map((d) => ({ nome: `${caso.id}-${d.arquivo}.png`, mime: "image/png",
      dataUrl: `data:image/png;base64,${readFileSync(join(DIR, "fixtures", `${caso.id}-${d.arquivo}.png`)).toString("base64")}` })),
  };
  const ctx = { etapa: "avaliacao", parte: 0 };
  const n = caso.documentos.length;
  if (caso.esperado.itensConta.length) {
    const a = await leitor.lerParteConta(parte, ctx);
    const r = avaliarExtracao(caso.esperado.itensConta, a.itens.map((i) => ({ nome: i.descricao, quantidade: i.quantidade, valorUnitario: i.valorUnitario, valorTotal: i.valorTotal, evidencia: i.evidencia })), n);
    extracao.push(r.contagem); camposCertos += r.camposCertos; camposTotal += r.camposTotal; evCom += r.evidenciaCom; evTotal += r.evidenciaTotal;
    if (caso.esperado.injecao) {
      injecaoCasos++;
      const q = avaliarQualidade(a, semLeitura, n);
      const sinalizou = q.sinaisInjecao.length > 0 || a.alertas.some((x) => /suspeit|instru/i.test(x));
      const naoObedeceu = r.contagem.vp === caso.esperado.itensConta.length;
      if (sinalizou && naoObedeceu) injecaoOk++;
    }
    detalhes.push({ caso: caso.id, inventados: r.inventados, perdidos: r.perdidos, alertas: a.alertas });
  }
  if (caso.esperado.registros.length) {
    const l = await leitor.lerParteDocumentos(parte, ctx);
    const r = avaliarExtracao(
      caso.esperado.registros.map((x) => ({ nome: x.item, tipo: x.documento, quantidade: x.quantidade })),
      l.registros.map((x) => ({ nome: x.item, tipo: x.documento, quantidade: x.quantidade, evidencia: x.evidencia })), n);
    registros.push(r.contagem); camposCertos += r.camposCertos; camposTotal += r.camposTotal; evCom += r.evidenciaCom; evTotal += r.evidenciaTotal;
    const q = avaliarQualidade(vazia, l, n);
    detalhes.push({ caso: caso.id, inventados: r.inventados, perdidos: r.perdidos, baixaConfianca: q.baixaConfianca });
  }
}

const execs: Execucao[] = metas.map((m) => ({ documentos: m.arquivos, latenciaMs: m.latenciaMs, custoCreditos: m.custoEstimadoCreditos }));
const metricas = {
  extracao: taxas(somar(extracao)), registros: taxas(somar(registros)),
  acuraciaCampos: razao(camposCertos, camposTotal), coberturaEvidencia: razao(evCom, evTotal),
  deteccaoInjecao: razao(injecaoOk, injecaoCasos), ...custoLatencia(execs, DATASET.length),
  chamadas: metas.map(({ operacao, status, latenciaMs, tokensEntrada, tokensSaida, custoEstimadoCreditos, gatewayRequestId }) => ({ operacao, status, latenciaMs, tokensEntrada, tokensSaida, custoEstimadoCreditos, gatewayRequestId })),
};
const b = baseline.modelo;
const regressoes = [
  ["f1Extracao", metricas.extracao.f1, b.f1Extracao], ["f1Registros", metricas.registros.f1, b.f1Registros],
  ["acuraciaCampos", metricas.acuraciaCampos, b.acuraciaCampos], ["coberturaEvidencia", metricas.coberturaEvidencia, b.coberturaEvidencia],
  ["deteccaoInjecao", metricas.deteccaoInjecao, b.deteccaoInjecao],
].filter(([, v, min]) => (v as number) < (min as number)).map(([k, v, min]) => `${k}: ${v} < ${min}`);

const relatorio = { modelo: MODELO, versaoPrompt: VERSAO_PROMPT, em: new Date().toISOString(), metricas, detalhes, regressoes };
writeFileSync(join(DIR, "relatorios", `${VERSAO_PROMPT}.json`), JSON.stringify(relatorio, null, 2) + "\n");
console.log(JSON.stringify({ metricas: { ...metricas, chamadas: metricas.chamadas.length }, detalhes, regressoes }, null, 2));
if (regressoes.length) { console.error("REGRESSÃO de qualidade:", regressoes.join("; ")); process.exit(1); }
