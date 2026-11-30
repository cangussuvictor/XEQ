import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState, type ReactNode } from "react";

const nav = [
  { to: "/", label: "Início" },
  { to: "/auditoria", label: "Contas" },
  { to: "/cruzamento", label: "Cirurgia" },
  { to: "/enfermaria", label: "Enfermaria" },
  { to: "/custos", label: "Custos" },
] as const;

export function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-sidebar-ink text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5">
          <Link to="/" className="font-mono text-xl font-semibold tracking-tight shrink-0">XEQ<span className="text-white/40">.</span></Link>
          <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto text-sm">
            {nav.map((n) => (
              <Link key={n.to} to={n.to} activeOptions={{ exact: true }}
                className="rounded-full px-3 py-1.5 whitespace-nowrap text-white/60 transition-colors hover:text-white"
                activeProps={{ className: "bg-white/10 text-white" }}>
                {n.label}
              </Link>
            ))}
          </nav>
          <SairOuEntrar />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10 min-w-0">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 mb-10 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>
        <div className="space-y-6">{children}</div>
      </main>
    </div>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "loss" | "ok" }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <div className="text-xs tracking-wide text-muted-foreground">{label}</div>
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
    <div className="shrink-0 flex items-center gap-1 text-sm">
      {email === null && <Link to="/auth" className="text-white/70 hover:text-white px-3 py-2">Entrar</Link>}
      {email && <><span className="hidden lg:block max-w-40 px-2 text-xs text-white/40 truncate">{email}</span>
        <button type="button" onClick={sair} className="text-white/60 hover:text-white px-2 py-1.5">Sair</button></>}
    </div>
  );
}
