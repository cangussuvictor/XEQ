import { gerarAlertas } from "@/lib/alertas";
import type { AnaliseConta } from "@/lib/upload-conta";
import { brl } from "@/lib/xeq";

export function AlertasConta({ analise, limite }: { analise: AnaliseConta; limite?: number }) {
  const todos = gerarAlertas(analise);
  const lista = limite ? todos.slice(0, limite) : todos;
  const altas = todos.filter((a) => a.gravidade === "alta").length;
  return (
    <section className="mb-6 rounded-lg border border-destructive/30 bg-card p-5">
      <h2 className="font-medium">🚩 Red flags da conta</h2>
      <p className="mt-1 mb-4 text-xs text-muted-foreground">{todos.length} alerta(s) · {altas} grave(s). Tudo que não bate é listado aqui.</p>
      {todos.length === 0 ? <p className="text-sm">Nenhuma inconsistência encontrada.</p> : (
        <ul className="space-y-2">
          {lista.map((a, k) => (
            <li key={k} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-md p-3 text-sm ${a.gravidade === "alta" ? "bg-destructive/10" : "bg-muted"}`}>
              <div className="min-w-0"><span className={`mr-2 text-xs font-semibold uppercase ${a.gravidade === "alta" ? "text-destructive" : "text-muted-foreground"}`}>{a.gravidade === "alta" ? "Grave" : "Atenção"}</span>{a.titulo}<div className="text-xs text-muted-foreground">{a.detalhe}</div></div>
              {a.valor !== null && <span className="shrink-0 font-mono">{brl(a.valor)}</span>}
            </li>
          ))}
        </ul>
      )}
      {limite && todos.length > limite && <p className="mt-3 text-xs text-muted-foreground">+{todos.length - limite} alertas em Auditoria de contas.</p>}
    </section>
  );
}
