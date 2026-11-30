import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — XEQ" },
      { name: "description", content: "Acesse o XEQ para auditar e salvar as contas cirúrgicas do hospital." },
      { property: "og:title", content: "Entrar — XEQ" },
      { property: "og:description", content: "Acesso da equipe de auditoria e faturamento hospitalar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Auth,
});

const G = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
);

function Auth() {
  const navigate = useNavigate();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { if (data.session) navigate({ to: "/cruzamento", replace: true }); });
  }, [navigate]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setOcupado(true); setMsg(undefined);
    if (modo === "entrar") {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      setOcupado(false);
      if (error) return setMsg("E-mail ou senha incorretos.");
      navigate({ to: "/cruzamento" });
    } else {
      const { error } = await supabase.auth.signUp({ email, password: senha, options: { emailRedirectTo: window.location.origin + "/cruzamento" } });
      setOcupado(false);
      setMsg(error ? "Não foi possível criar a conta. Verifique o e-mail e use uma senha de 6+ caracteres." : "Conta criada. Confirme pelo link enviado ao seu e-mail.");
    }
  }

  async function social(p: "google" | "lovable") {
    const r = await lovable.auth.signInWithOAuth(p, { redirect_uri: window.location.origin + "/auth" });
    if (r.error) return setMsg("Não foi possível entrar. Tente novamente.");
    if (r.redirected) return;
    navigate({ to: "/cruzamento" });
  }

  return (
    <div className="min-h-screen grid place-items-center p-5 bg-background">
      <div className="w-full max-w-sm rounded-lg border bg-card p-6">
        <div className="font-mono text-2xl font-semibold">XEQ<span className="text-muted-foreground">.</span></div>
        <h1 className="text-lg font-medium mt-4">{modo === "entrar" ? "Entrar" : "Criar conta"}</h1>
        <p className="text-sm text-muted-foreground mb-5">Os dados das cirurgias auditadas ficam salvos na sua conta.</p>
        <div className="grid gap-2">
          <Button type="button" variant="outline" onClick={() => social("google")}><G />Continuar com Google</Button>
          <Button type="button" variant="outline" onClick={() => social("lovable")}><LovableMark />Continuar com Lovable</Button>
        </div>
        <div className="my-4 text-center text-xs text-muted-foreground">ou com e-mail</div>
        <form onSubmit={enviar} className="grid gap-3">
          <div className="grid gap-1"><Label htmlFor="email">E-mail</Label><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor="senha">Senha</Label><Input id="senha" type="password" required minLength={6} value={senha} onChange={(e) => setSenha(e.target.value)} /></div>
          <Button type="submit" disabled={ocupado}>{modo === "entrar" ? "Entrar" : "Criar conta"}</Button>
        </form>
        {msg && <p className="text-sm mt-3">{msg}</p>}
        <button type="button" className="text-sm text-primary mt-4 underline-offset-4 hover:underline" onClick={() => { setModo(modo === "entrar" ? "criar" : "entrar"); setMsg(undefined); }}>
          {modo === "entrar" ? "Não tem conta? Criar conta" : "Já tem conta? Entrar"}
        </button>
      </div>
    </div>
  );
}
