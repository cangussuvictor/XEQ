import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState, type ReactNode } from "react";

const nav = [
  { to: "/", label: "Visão geral" },
  { to: "/cruzamento", label: "Cruzamento cirúrgico" },
  { to: "/enfermaria", label: "Cruzamento na enfermaria" },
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
        <SairOuEntrar />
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

function SairOuEntrar() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>();
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null)); }, []);
  async function sair() {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  return (
    <div className="md:mt-auto shrink-0 flex md:flex-col gap-2 text-sm">
      {email === null && <Link to="/auth" className="text-white/70 hover:text-white px-3 py-2">Entrar</Link>}
      {email && <><span className="hidden md:block px-3 text-xs text-white/40 truncate">{email}</span>
        <button type="button" onClick={sair} className="text-left text-white/70 hover:text-white px-3 py-2">Sair</button></>}
    </div>
  );
}
