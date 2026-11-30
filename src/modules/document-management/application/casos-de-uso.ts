import { consolidarLeituras, type AnaliseConta } from "@/lib/upload-conta";
import { auditarDocumentos, juntarLeituras, VERSAO_REGRAS } from "@/lib/auditoria-documental";
import { erro, normalizarErro } from "@/modules/shared/erros";
import { planejarEnvio, type ArquivoDeclarado } from "../domain/envio";
import { limiteExpiracao } from "../domain/processamento";
import { lerEmPartes } from "./ler-em-partes";
import type { Armazenamento, ConferenciaDocumental, LeitorIA, RepositorioEnvios } from "./ports";

export interface Dependencias {
  envios: RepositorioEnvios;
  armazenamento: Armazenamento;
  ia: LeitorIA;
  agora: () => Date;
}

/**
 * Registrar envio.
 * Pré: usuário autenticado; 1–100 arquivos PDF/JPG/PNG/WebP até 20 MB. Autorização: caminhos só na pasta do usuário (verificado também no banco).
 * Efeito: envio + arquivos gravados numa transação. Falha: nada gravado. Resultado: caminhos onde o cliente deve enviar cada arquivo.
 */
export async function registrarEnvio(d: Pick<Dependencias, "envios">, cmd: { usuarioId: string; contaId: string; arquivos: ArquivoDeclarado[] }) {
  const plano = planejarEnvio(cmd.usuarioId, cmd.contaId, cmd.arquivos);
  if (typeof plano === "string") throw erro("VALIDACAO", plano);
  try { await d.envios.registrar(cmd.contaId, plano); }
  catch (e) { throw erro("FALHA_BANCO", "Não foi possível registrar o envio. Nada foi salvo; tente novamente.", e); }
  return { contaId: cmd.contaId, arquivos: plano.map((p) => ({ ordem: p.ordem, caminho: p.caminho_arquivo })) };
}

/** Cancelar envio incompleto. Pré: envio do próprio usuário. Efeito: remove envio e arquivos (cascade). */
export async function cancelarEnvio(d: Pick<Dependencias, "envios">, cmd: { contaId: string }) {
  if (!(await d.envios.buscar(cmd.contaId))) throw erro("NAO_ENCONTRADO", "Envio não encontrado.");
  await d.envios.excluir(cmd.contaId);
}

/**
 * Ler a conta (extração consolidada).
 * Pré: envio existe para o usuário (RLS) e tem arquivos. Invariante: uma leitura ativa por envio (reserva atômica; expira em 10 min).
 * Efeitos: status processando → concluida com a análise, ou → erro com mensagem segura. Arquivos nunca são apagados.
 */
export async function lerConta(d: Dependencias, cmd: { contaId: string }): Promise<AnaliseConta> {
  const envio = await d.envios.buscar(cmd.contaId);
  if (!envio) throw erro("NAO_ENCONTRADO", "Conta enviada não encontrada.");
  const arquivos = await d.envios.listarArquivos(cmd.contaId);
  if (arquivos.length === 0) throw erro("NAO_ENCONTRADO", "Este envio não tem arquivos.");
  const agora = d.agora();
  const token = await d.envios.reservarLeitura(cmd.contaId, agora, limiteExpiracao(agora));
  if (!token) throw erro("EM_PROCESSAMENTO");
  try {
    const partes = await lerEmPartes(arquivos, d.armazenamento, (p) => d.ia.lerParteConta(p));
    const analise = partes.length === 1 ? partes[0]! : consolidarLeituras(partes);
    await d.envios.concluirLeitura(cmd.contaId, token, analise);
    return analise;
  } catch (e) {
    const n = normalizarErro(e, "FALHA_IA");
    await d.envios.registrarFalha(cmd.contaId, token, n.message).catch(() => undefined);
    throw n;
  }
}

/**
 * Conferir documentos (auditoria documental).
 * Pré: envio existe e tem arquivos. Regras financeiras e de documentos obrigatórios rodam aqui, no servidor (função pura auditarDocumentos).
 * Efeito: grava leitura + resultado + versões de modelo, prompt e regras (reprodutível). Falha: nada é sobrescrito.
 */
export async function conferirDocumentos(d: Dependencias, cmd: { contaId: string }): Promise<ConferenciaDocumental> {
  if (!(await d.envios.buscar(cmd.contaId))) throw erro("NAO_ENCONTRADO", "Envio não encontrado.");
  const arquivos = await d.envios.listarArquivos(cmd.contaId);
  if (arquivos.length === 0) throw erro("NAO_ENCONTRADO", "Este envio não tem arquivos.");
  const partes = await lerEmPartes(arquivos, d.armazenamento, (p) => d.ia.lerParteDocumentos(p));
  const leitura = juntarLeituras(partes);
  const conferencia: ConferenciaDocumental = {
    versao: 1, modelo: d.ia.modelo, versaoPrompt: d.ia.versaoPrompt, versaoRegras: VERSAO_REGRAS,
    em: d.agora().toISOString(), leitura, resultado: auditarDocumentos(leitura),
  };
  await d.envios.salvarConferencia(cmd.contaId, conferencia);
  return conferencia;
}
