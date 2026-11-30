import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { contaQuery, contasListaQuery, type ContaBase } from "@/lib/conta-real";
import { brl } from "@/lib/xeq";

const CHAVE = "xeq:conta-selecionada";

/** Carrega a conta real escolhida pelo usuário (padrão: a com mais arquivos); sem contas, nada fictício é mostrado. */
export function ComContaBase({ children }: { children: (c: ContaBase) => ReactNode }) {
  const lista = useQuery(contasListaQuery);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  useEffect(() => { setEscolhida(localStorage.getItem(CHAVE)); }, []);
  const contas = lista.data ?? [];
  const id = contas.find((c) => c.id === escolhida)?.id ?? contas[0]?.id;
  const conta = useQuery({ ...contaQuery(id ?? ""), enabled: !!id });

  if (lista.isPending) return <p className="text-sm text-muted-foreground" role="status">Carregando contas…</p>;
  if (lista.isError) return <Erro onRetry={() => lista.refetch()} />;
  if (!id) return (
    <div className="rounded-xl border bg-card p-5 text-sm">
      Nenhuma conta analisada ainda. <Link to="/auditoria" className="font-medium text-primary underline">Envie as fotos em Contas</Link>.
    </div>
  );
  return (
    <>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:max-w-xl">
        Conta analisada ({contas.length} salvas)
        <select value={id} aria-label="Conta analisada"
          onChange={(e) => { setEscolhida(e.target.value); localStorage.setItem(CHAVE, e.target.value); }}
          className="rounded-lg border bg-card px-3 py-2 text-sm text-foreground">
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.rotulo} — {c.arquivos} arquivo(s) · {new Date(c.enviadaEm).toLocaleDateString("pt-BR")}{c.total !== null ? ` · ${brl(c.total)}` : ""}
            </option>
          ))}
        </select>
      </label>
      {conta.isPending && <p className="text-sm text-muted-foreground" role="status">Carregando a conta…</p>}
      {conta.isError && <Erro onRetry={() => conta.refetch()} />}
      {conta.data && children(conta.data)}
    </>
  );
}

function Erro({ onRetry }: { onRetry: () => void }) {
  return (
    <p className="text-sm text-destructive">Não foi possível carregar. <button type="button" onClick={onRetry} className="font-medium underline">Tentar de novo</button></p>
  );
}

export function OrigemConta({ c }: { c: ContaBase }) {
  return (
    <p className="mb-4 text-xs text-muted-foreground">
      Enviada em {new Date(c.enviadaEm).toLocaleString("pt-BR")} · {c.arquivos} arquivo(s) · {c.analise.itens.length} itens lidos · valores Brasíndice conforme impressos na conta.
    </p>
  );
}
