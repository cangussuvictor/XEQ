import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

const nav = [
  { to: "/", label: "Visão geral" },
  { to: "/cruzamento", label: "Cruzamento de documentos" },
  { to: "/auditoria", label: "Auditoria de contas" },
  { to: "/custos", label: "Custo por procedimento" },
] as const;

export function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="bg-sidebar-ink text-white md:min-h-screen p-5 flex md:flex-col gap-6 items-center md:items-stretch overflow-x-auto">
        <div className="font-mono text-2xl font-semibold tracking-tight shrink-0">XEQ<span className="text-primary-foreground/50">.</span></div>
        <nav className="flex md:flex-col gap-1 text-sm">
          {nav.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: true }}
              className="rounded-md px-3 py-2 whitespace-nowrap text-white/70 hover:bg-white/10 hover:text-white"
              activeProps={{ className: "bg-white/10 text-white font-medium" }}>
              {n.label}
            </Link>
          ))}
        </nav>
        <p className="hidden md:block mt-auto text-xs text-white/40">Dados de exemplo · contas de convênio</p>
      </aside>
      <main className="p-5 md:p-10 min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground mt-1 mb-8">{subtitle}</p>
        {children}
      </main>
    </div>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "loss" | "ok" }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-2 font-mono text-2xl font-semibold ${tone === "loss" ? "text-destructive" : tone === "ok" ? "text-primary" : ""}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
