import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { contaBaseQuery, type ContaBase } from "@/lib/conta-real";

/** Carrega a conta real enviada pelo hospital; sem ela, nada é mostrado (o sistema não usa exemplos fictícios). */
export function ComContaBase({ children }: { children: (c: ContaBase) => ReactNode }) {
  const q = useQuery(contaBaseQuery);
  if (q.isPending) return <p className="text-sm text-muted-foreground" role="status">Carregando a conta analisada…</p>;
  if (q.isError) return <p className="text-sm text-destructive">Não foi possível carregar a conta analisada.</p>;
  if (!q.data) return (
    <div className="rounded-lg border bg-card p-5 text-sm">
      Nenhuma conta real analisada ainda. <Link to="/auditoria" className="font-medium text-primary underline">Envie as fotos da conta em Auditoria de contas</Link>.
    </div>
  );
  return <>{children(q.data)}</>;
}

export function OrigemConta({ c }: { c: ContaBase }) {
  return (
    <p className="mb-4 text-xs text-muted-foreground">
      Base: conta real enviada em {new Date(c.enviadaEm).toLocaleString("pt-BR")} · {c.arquivos} arquivo(s) · {c.analise.itens.length} itens lidos · valores conforme impressos na conta (não Brasíndice).
    </p>
  );
}
