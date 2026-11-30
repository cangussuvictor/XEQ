import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileText, LoaderCircle, LockKeyhole, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { analisarConta } from "@/lib/contas.functions";
import { brl } from "@/lib/xeq";
import { AuditoriaDocumental } from "@/components/AuditoriaDocumental";
import { erroArquivosConta, MAXIMO_ARQUIVOS_CONTA, type AnaliseConta } from "@/lib/upload-conta";

type ArquivoConta = Tables<"arquivos_conta">;
type ContaEnviada = Tables<"contas_enviadas"> & { arquivos_conta: ArquivoConta[] };

const rotuloStatus: Record<string, string> = {
  enviado: "Aguardando leitura",
  processando: "Lendo todos os arquivos",
  concluida: "Análise completa salva",
  erro: "Revisar leitura",
};

export function UploadConta() {
  const [logado, setLogado] = useState<boolean | null>(null);
  const [contas, setContas] = useState<ContaEnviada[]>([]);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [progressoEnvio, setProgressoEnvio] = useState("");
  const [processandoId, setProcessandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const analisar = useServerFn(analisarConta);
  const queryClient = useQueryClient();

  const carregar = useCallback(async () => {
    const { data, error: erroLista } = await supabase
      .from("contas_enviadas")
      .select("*, arquivos_conta(*)")
      .order("created_at", { ascending: false })
      .limit(20);
    if (erroLista) {
      setErro("Não foi possível carregar suas contas enviadas.");
      return;
    }
    const contasCarregadas = data.map((conta) => ({
      ...conta,
      arquivos_conta: [...conta.arquivos_conta].sort((a, b) => a.ordem - b.ordem),
    }));
    setContas(contasCarregadas);
    setSelecionadaId((atual) => contasCarregadas.some((c) => c.id === atual) ? atual : contasCarregadas[0]?.id ?? null);
  }, []);

  useEffect(() => {
    let ativo = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!ativo) return;
      setLogado(Boolean(data.user));
      if (data.user) void carregar();
    });
    return () => { ativo = false; };
  }, [carregar]);

  async function executarAnalise(id: string) {
    setProcessandoId(id);
    setErro(null);
    try {
      await analisar({ data: { id } });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível analisar a conta.");
    } finally {
      await carregar();
      await queryClient.invalidateQueries({ queryKey: ["conta-base"] });
      setProcessandoId(null);
    }
  }

  async function enviar(lista: FileList | File[]) {
    const arquivos = Array.from(lista);
    const erroValidacao = erroArquivosConta(arquivos);
    if (erroValidacao) return setErro(erroValidacao);
    const primeiro = arquivos[0];
    if (!primeiro) return;

    setEnviando(true);
    setErro(null);
    setProgressoEnvio(`0/${arquivos.length}`);
    let cadastroCriado = false;
    const caminhosEnviados: string[] = [];
    const id = crypto.randomUUID();

    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Entre na sua conta para enviar documentos.");

      const registros = arquivos.map((arquivo, indice) => {
        const nomeSeguro = arquivo.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9._-]/g, "_").slice(-110) || `arquivo-${indice + 1}`;
        const caminho = `${auth.user.id}/${id}/${String(indice + 1).padStart(2, "0")}-${nomeSeguro}`;
        return {
          conta_id: id,
          nome_arquivo: arquivo.name,
          caminho_arquivo: caminho,
          tipo_mime: arquivo.type,
          tamanho_bytes: arquivo.size,
          ordem: indice + 1,
        };
      });
      const primeiroRegistro = registros[0];
      if (!primeiroRegistro) throw new Error("Selecione pelo menos um arquivo.");

      const { error: erroCadastro } = await supabase.from("contas_enviadas").insert({
        id,
        nome_arquivo: primeiro.name,
        caminho_arquivo: primeiroRegistro.caminho_arquivo,
        tipo_mime: primeiro.type,
        tamanho_bytes: primeiro.size,
      });
      if (erroCadastro) throw erroCadastro;
      cadastroCriado = true;

      const { error: erroArquivos } = await supabase.from("arquivos_conta").insert(registros);
      if (erroArquivos) throw erroArquivos;

      for (const [indice, arquivo] of arquivos.entries()) {
        const registro = registros[indice];
        if (!registro) throw new Error("Não foi possível organizar os arquivos da conta.");
        setProgressoEnvio(`${indice + 1}/${arquivos.length}`);
        const { error: erroUpload } = await supabase.storage
          .from("contas-hospitalares")
          .upload(registro.caminho_arquivo, arquivo, { contentType: arquivo.type, upsert: false });
        if (erroUpload) throw erroUpload;
        caminhosEnviados.push(registro.caminho_arquivo);
      }

      setSelecionadaId(id);
      await carregar();
      setEnviando(false);
      await executarAnalise(id);
    } catch (e) {
      console.error("Envio de conta", e);
      if (caminhosEnviados.length > 0) {
        await supabase.storage.from("contas-hospitalares").remove(caminhosEnviados);
      }
      if (cadastroCriado) await supabase.from("contas_enviadas").delete().eq("id", id);
      setErro("Não foi possível salvar todos os arquivos da conta. Nenhuma análise incompleta foi criada; tente enviar novamente.");
    } finally {
      setEnviando(false);
      setProgressoEnvio("");
    }
  }

  const selecionada = contas.find((c) => c.id === selecionadaId) ?? null;
  const analise = selecionada?.analise as unknown as AnaliseConta | null;

  return (
    <section className="mb-8 rounded-xl border bg-card overflow-hidden" aria-labelledby="upload-conta-titulo">
      <div className="border-b bg-muted/30 p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
              <LockKeyhole className="size-3.5" /> Área privada do hospital
            </div>
            <h2 id="upload-conta-titulo" className="mt-2 text-lg font-semibold tracking-tight">Analisar uma conta real completa</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Selecione todas as fotos de uma vez. Elas formarão uma única conta fechada e serão analisadas em conjunto.
            </p>
          </div>
          <span className="rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground">Até {MAXIMO_ARQUIVOS_CONTA} arquivos · 20 MB cada</span>
        </div>
      </div>

      <div className="p-5 md:p-6">
        {logado === false ? (
          <div className="rounded-lg border border-dashed p-6 text-center">
            <p className="text-sm text-muted-foreground">Entre para enviar e guardar contas com dados de pacientes.</p>
            <Link to="/auth" className="mt-3 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Entrar para enviar</Link>
          </div>
        ) : (
          <>
            <label
              htmlFor="arquivo-conta-real"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files.length > 0 && !enviando && processandoId === null) void enviar(e.dataTransfer.files);
              }}
              className={`flex cursor-pointer flex-col items-center rounded-lg border border-dashed px-5 py-7 text-center transition-colors hover:border-primary hover:bg-primary/5 ${enviando || processandoId ? "pointer-events-none opacity-60" : ""}`}
            >
              {enviando ? <LoaderCircle className="size-7 animate-spin text-primary" /> : <Upload className="size-7 text-primary" />}
              <span className="mt-3 text-sm font-medium">
                {enviando ? `Salvando todos os arquivos com segurança… ${progressoEnvio}` : "Selecione ou arraste todas as fotos da conta"}
              </span>
              <span className="mt-1 text-xs text-muted-foreground">JPG, PNG, WebP ou PDF · todas as imagens e a análise ficam salvas</span>
              <input
                id="arquivo-conta-real"
                className="sr-only"
                type="file"
                multiple
                accept="application/pdf,image/jpeg,image/png,image/webp"
                disabled={enviando || processandoId !== null || logado !== true}
                onChange={(e) => {
                  if (e.currentTarget.files && e.currentTarget.files.length > 0) void enviar(e.currentTarget.files);
                  e.currentTarget.value = "";
                }}
              />
            </label>

            <div className="mt-3 flex items-start gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <p>Os valores extraídos vêm da conta enviada, que já é precificada pela Brasíndice.</p>
            </div>
            {processandoId && (
              <div className="mt-4 flex items-center gap-2 text-sm text-primary" role="status">
                <LoaderCircle className="size-4 animate-spin" /> Lendo todos os arquivos juntos e organizando a conta completa…
              </div>
            )}
            {erro && <p className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">{erro}</p>}

            {contas.length > 0 && (
              <div className="mt-6 grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
                <div>
                  <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Contas salvas</h3>
                  <ul className="space-y-2">
                    {contas.map((conta) => (
                      <li key={conta.id}>
                        <button
                          type="button"
                          onClick={() => setSelecionadaId(conta.id)}
                          className={`w-full rounded-lg border p-3 text-left ${conta.id === selecionadaId ? "border-primary ring-2 ring-primary/15" : "hover:border-foreground/25"}`}
                        >
                          <div className="flex items-start gap-2">
                            <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium">{conta.nome_arquivo}</div>
                              <div className="mt-1 text-xs text-muted-foreground">
                                {conta.arquivos_conta.length} {conta.arquivos_conta.length === 1 ? "arquivo salvo" : "arquivos salvos"} · {new Date(conta.created_at).toLocaleDateString("pt-BR")}
                              </div>
                              <div className={`mt-2 text-xs ${conta.status === "erro" ? "text-destructive" : conta.status === "concluida" ? "text-primary" : "text-muted-foreground"}`}>
                                {processandoId === conta.id ? "Lendo todos os arquivos" : rotuloStatus[conta.status] ?? conta.status}
                              </div>
                            </div>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {selecionada && (
                  <div className="min-w-0 rounded-lg border p-4 md:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-medium">{selecionada.paciente || selecionada.nome_arquivo}</h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {[selecionada.numero_conta && `Conta ${selecionada.numero_conta}`, selecionada.convenio, selecionada.procedimento].filter(Boolean).join(" · ") || "Dados do cabeçalho não identificados"}
                        </p>
                      </div>
                      {selecionada.total_cobrado !== null && <div className="text-right"><div className="text-xs text-muted-foreground">Total na conta completa</div><div className="font-mono text-lg font-semibold">{brl(Number(selecionada.total_cobrado))}</div></div>}
                    </div>

                    <div className="mt-4 rounded-md border bg-muted/20 p-3">
                      <h4 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Arquivos desta conta · {selecionada.arquivos_conta.length}</h4>
                      <ul className="mt-2 space-y-2">
                        {selecionada.arquivos_conta.map((arquivo) => (
                          <li key={arquivo.id} className="flex items-start gap-2 text-xs">
                            <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                            <span className="min-w-0 flex-1 break-words">{arquivo.ordem}. {arquivo.nome_arquivo}</span>
                            <span className="shrink-0 text-muted-foreground">{(arquivo.tamanho_bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {selecionada.status === "erro" && (
                      <div className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                        {selecionada.erro}
                        <button type="button" onClick={() => void executarAnalise(selecionada.id)} disabled={processandoId !== null} className="ml-2 font-medium underline disabled:opacity-50">Tentar novamente</button>
                      </div>
                    )}
                    {selecionada.status === "processando" && (
                      <div className="mt-4 rounded-md bg-muted p-3 text-sm">
                        A leitura está em andamento ou foi interrompida. Todos os arquivos continuam salvos.
                        <button type="button" onClick={() => void executarAnalise(selecionada.id)} className="ml-2 font-medium underline disabled:opacity-50">Retomar leitura</button>
                      </div>
                    )}
                    {selecionada.status === "enviado" && (
                      <button type="button" onClick={() => void executarAnalise(selecionada.id)} disabled={processandoId !== null} className="mt-4 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Iniciar leitura consolidada</button>
                    )}
                    {selecionada.status === "concluida" && <AuditoriaDocumental key={selecionada.id} contaId={selecionada.id} salva={selecionada.auditoria_documental} onAtualizada={carregar} />}
                    {analise && (
                      <div className="mt-5">
                        <div className="flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="size-4" /> {analise.resumo || `${analise.itens.length} itens identificados na conta completa.`}</div>
                        {analise.alertas.length > 0 && (
                          <ul className="mt-3 space-y-1 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
                            {analise.alertas.map((alerta, i) => <li key={i}>• {alerta}</li>)}
                          </ul>
                        )}
                        <div className="mt-4 overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="text-left text-xs text-muted-foreground">
                              <tr><th className="py-2 pr-3">Item</th><th className="pr-3 text-right">Qtd.</th><th className="pr-3 text-right">Unitário</th><th className="pr-3 text-right">Total</th><th className="text-right">Pág.</th></tr>
                            </thead>
                            <tbody>
                              {analise.itens.map((item, i) => (
                                <tr key={`${item.descricao}-${i}`} className="border-t">
                                  <td className="py-2 pr-3">{item.descricao}<div className="text-xs text-muted-foreground">{item.categoria}</div></td>
                                  <td className="pr-3 text-right font-mono">{item.quantidade ?? "—"} {item.unidade}</td>
                                  <td className="pr-3 text-right font-mono">{item.valorUnitario === null ? "—" : brl(item.valorUnitario)}</td>
                                  <td className="pr-3 text-right font-mono">{item.valorTotal === null ? "—" : brl(item.valorTotal)}</td>
                                  <td className="text-right font-mono text-muted-foreground">{item.pagina ?? "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {analise.itens.length === 0 && <p className="border-t py-5 text-center text-sm text-muted-foreground">Nenhum item foi identificado com segurança.</p>}
                        </div>
                        <p className="mt-4 text-xs text-muted-foreground">Extração automática consolidada e salva: revise os valores contra os documentos originais antes de usar no faturamento.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
