import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, FileText, LoaderCircle, LockKeyhole, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { analisarConta } from "@/lib/contas.functions";
import { brl } from "@/lib/xeq";
import { erroArquivoConta, type AnaliseConta } from "@/lib/upload-conta";

type ContaEnviada = Tables<"contas_enviadas">;

const rotuloStatus: Record<string, string> = {
  enviado: "Aguardando leitura",
  processando: "Lendo documento",
  concluida: "Leitura concluída",
  erro: "Revisar leitura",
};

export function UploadConta() {
  const [logado, setLogado] = useState<boolean | null>(null);
  const [contas, setContas] = useState<ContaEnviada[]>([]);
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [processandoId, setProcessandoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const analisar = useServerFn(analisarConta);

  const carregar = useCallback(async () => {
    const { data, error: erroLista } = await supabase
      .from("contas_enviadas")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);
    if (erroLista) {
      setErro("Não foi possível carregar suas contas enviadas.");
      return;
    }
    setContas(data);
    setSelecionadaId((atual) => data.some((c) => c.id === atual) ? atual : data[0]?.id ?? null);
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
      setProcessandoId(null);
    }
  }

  async function enviar(arquivo: File) {
    const erroValidacao = erroArquivoConta(arquivo);
    if (erroValidacao) return setErro(erroValidacao);
    setEnviando(true);
    setErro(null);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Entre na sua conta para enviar um documento.");
      const id = crypto.randomUUID();
      const nomeSeguro = arquivo.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "conta.pdf";
      const caminho = `${auth.user.id}/${id}/${nomeSeguro}`;
      const { error: erroCadastro } = await supabase.from("contas_enviadas").insert({
        id,
        nome_arquivo: arquivo.name,
        caminho_arquivo: caminho,
        tipo_mime: arquivo.type,
        tamanho_bytes: arquivo.size,
      });
      if (erroCadastro) throw erroCadastro;
      const { error: erroUpload } = await supabase.storage
        .from("contas-hospitalares")
        .upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
      if (erroUpload) {
        await supabase.from("contas_enviadas").delete().eq("id", id);
        throw erroUpload;
      }
      setSelecionadaId(id);
      await carregar();
      setEnviando(false);
      await executarAnalise(id);
    } catch (e) {
      console.error("Envio de conta", e);
      setErro("Não foi possível enviar a conta. Verifique o arquivo e tente novamente.");
    } finally {
      setEnviando(false);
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
            <h2 id="upload-conta-titulo" className="mt-2 text-lg font-semibold tracking-tight">Analisar uma conta real</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Envie a conta completa. A IA extrai os itens e valores impressos para você revisar antes da auditoria.
            </p>
          </div>
          <span className="rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground">PDF ou imagem · até 20 MB</span>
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
                const arquivo = e.dataTransfer.files[0];
                if (arquivo && !enviando && processandoId === null) void enviar(arquivo);
              }}
              className={`flex cursor-pointer flex-col items-center rounded-lg border border-dashed px-5 py-7 text-center transition-colors hover:border-primary hover:bg-primary/5 ${enviando || processandoId ? "pointer-events-none opacity-60" : ""}`}
            >
              {enviando ? <LoaderCircle className="size-7 animate-spin text-primary" /> : <Upload className="size-7 text-primary" />}
              <span className="mt-3 text-sm font-medium">{enviando ? "Enviando conta com segurança…" : "Selecione ou arraste a conta aqui"}</span>
              <span className="mt-1 text-xs text-muted-foreground">PDF, JPG, PNG ou WebP · a leitura começa após o envio</span>
              <input
                id="arquivo-conta-real"
                className="sr-only"
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                disabled={enviando || processandoId !== null || logado !== true}
                onChange={(e) => {
                  const arquivo = e.currentTarget.files?.[0];
                  if (arquivo) void enviar(arquivo);
                  e.currentTarget.value = "";
                }}
              />
            </label>

            <div className="mt-3 flex items-start gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <p>Os valores extraídos vêm da conta enviada. A conferência com a Brasíndice será feita quando a tabela atualizada e licenciada do hospital for fornecida.</p>
            </div>
            {processandoId && (
              <div className="mt-4 flex items-center gap-2 text-sm text-primary" role="status">
                <LoaderCircle className="size-4 animate-spin" /> Lendo todas as páginas e organizando os itens…
              </div>
            )}
            {erro && <p className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">{erro}</p>}

            {contas.length > 0 && (
              <div className="mt-6 grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
                <div>
                  <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Contas enviadas</h3>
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
                              <div className="mt-1 text-xs text-muted-foreground">{new Date(conta.created_at).toLocaleDateString("pt-BR")}</div>
                              <div className={`mt-2 text-xs ${conta.status === "erro" ? "text-destructive" : conta.status === "concluida" ? "text-primary" : "text-muted-foreground"}`}>
                                {processandoId === conta.id ? "Lendo documento" : rotuloStatus[conta.status] ?? conta.status}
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
                      {selecionada.total_cobrado !== null && <div className="text-right"><div className="text-xs text-muted-foreground">Total na conta</div><div className="font-mono text-lg font-semibold">{brl(Number(selecionada.total_cobrado))}</div></div>}
                    </div>

                    {selecionada.status === "erro" && (
                      <div className="mt-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                        {selecionada.erro}
                        <button type="button" onClick={() => void executarAnalise(selecionada.id)} disabled={processandoId !== null} className="ml-2 font-medium underline disabled:opacity-50">Tentar novamente</button>
                      </div>
                    )}
                    {selecionada.status === "enviado" && (
                      <button type="button" onClick={() => void executarAnalise(selecionada.id)} disabled={processandoId !== null} className="mt-4 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Iniciar leitura</button>
                    )}
                    {analise && (
                      <div className="mt-5">
                        <div className="flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="size-4" /> {analise.resumo || `${analise.itens.length} itens identificados no documento.`}</div>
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
                        <p className="mt-4 text-xs text-muted-foreground">Extração automática: revise os valores contra o documento original antes de usar no faturamento.</p>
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
