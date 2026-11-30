import { useMutation, useQueryClient } from "@tanstack/react-query";
import { salvarConferencia, cirurgiasQuery, type Conferencia } from "@/lib/cirurgias";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { lerEtiqueta } from "@/lib/etiqueta.functions";
import { conferirEtiqueta, type Etiqueta } from "@/lib/cruzamento";

const paraDataUrl = (f: File) => new Promise<string>((ok, erro) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = erro; r.readAsDataURL(f);
});

export function EtiquetaOpme({ registroId, descricao, registrada, ultima }: { registroId: string; descricao: string; registrada: Etiqueta; ultima?: Conferencia | undefined }) {
  const ler = useServerFn(lerEtiqueta);
  const qc = useQueryClient();
  const [foto, setFoto] = useState<string>();
  const m = useMutation({
    mutationFn: async (imagem: string) => {
      const r = await ler({ data: { imagem } });
      if (!r.erro) {
        const confere = conferirEtiqueta(registrada, r).every((l) => l.ok);
        await salvarConferencia(registroId, { lote: r.lote, serie: r.serie, registroAnvisa: r.registroAnvisa, confere });
      }
      return r;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: cirurgiasQuery.queryKey }),
  });
  const lida = m.data && !m.data.erro ? m.data : ultima;
  const linhas = lida ? conferirEtiqueta(registrada, lida) : undefined;
  const tudoOk = linhas?.every((l) => l.ok);
  return (
    <div className="rounded-md border p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
        <div className="min-w-0">
          <div className="font-medium text-sm">{descricao}</div>
          {linhas ? (
            <div className={`text-xs mt-0.5 ${tudoOk ? "text-primary" : "text-destructive"}`}>{tudoOk ? "Etiqueta confere com o registro da OPME" : "Etiqueta não confere"}</div>
          ) : <div className="text-xs text-muted-foreground mt-0.5">Aguardando foto da etiqueta</div>}
          {ultima && !m.data && <div className="text-xs text-muted-foreground">Conferência salva em {new Date(ultima.em).toLocaleString("pt-BR")}</div>}
        </div>
        <label className="shrink-0 cursor-pointer rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">
          {m.isPending ? "Lendo…" : foto ? "Trocar foto" : "Enviar foto da etiqueta"}
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={m.isPending}
            aria-label={`Foto da etiqueta — ${descricao}`}
            onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const u = await paraDataUrl(f); setFoto(u); m.mutate(u); }} />
        </label>
      </div>
      {m.data?.erro && <p className="text-sm text-destructive mt-2">{m.data.erro}</p>}
      {m.isError && <p className="text-sm text-destructive mt-2">Não foi possível ler a etiqueta. Tente novamente.</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)]">
        {foto && <img src={foto} alt={`Etiqueta de ${descricao}`} className="w-full sm:w-[120px] rounded border object-contain max-h-32" />}
        <table className="text-sm w-full">
          <thead className="text-xs text-muted-foreground text-left"><tr><th className="pr-3 py-1">Campo</th><th className="pr-3">Registro OPME</th><th className="pr-3">Lido na etiqueta</th><th /></tr></thead>
          <tbody>
            {(linhas ?? conferirEtiqueta(registrada, { lote: "", serie: "", registroAnvisa: "" }).map((l) => ({ ...l, lido: "" }))).map((l) => (
              <tr key={l.campo} className="border-t">
                <td className="pr-3 py-1">{l.label}</td>
                <td className="pr-3 font-mono">{l.registrado}</td>
                <td className="pr-3 font-mono">{lida ? (l.lido || "não legível") : "—"}</td>
                <td className={lida ? (l.ok ? "text-primary" : "text-destructive font-medium") : ""}>{lida ? (l.ok ? "OK" : "Diverge") : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
