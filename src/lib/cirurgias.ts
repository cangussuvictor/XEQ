import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cirurgias as exemplos, type Cirurgia, type Documento, type Registro } from "@/lib/cruzamento";

export interface Conferencia { lote: string; serie: string; registroAnvisa: string; confere: boolean; em: string }
export type RegistroSalvo = Registro & { id: string; ultimaConferencia?: Conferencia };
export type CirurgiaSalva = Omit<Cirurgia, "registros"> & { codigo: string; registros: RegistroSalvo[] };

const dataBr = (iso: string) => iso.split("-").reverse().join("/");
const dataIso = (br: string) => br.split("/").reverse().join("-");

async function carregar(): Promise<CirurgiaSalva[]> {
  const { data, error } = await supabase
    .from("cirurgias")
    .select("*, registros(*, conferencias_etiqueta(lote, serie, registro_anvisa, confere, created_at))")
    .order("data", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data.map((c) => ({
    id: c.id, codigo: c.codigo, paciente: c.paciente, convenio: c.convenio, procedimento: c.procedimento,
    cirurgiao: c.cirurgiao, anestesista: c.anestesista, data: dataBr(c.data),
    registros: [...c.registros].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => {
      const conf = [...r.conferencias_etiqueta].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return {
        id: r.id, descricao: r.descricao, categoria: r.categoria as Registro["categoria"], precoUnit: Number(r.preco_unit),
        esperado: r.esperado as Documento[], qtd: (r.qtd ?? {}) as Registro["qtd"],
        ...(r.etiqueta_lote !== null ? { etiqueta: { lote: r.etiqueta_lote, serie: r.etiqueta_serie ?? "", registroAnvisa: r.etiqueta_registro ?? "" } } : {}),
        ...(conf ? { ultimaConferencia: { lote: conf.lote, serie: conf.serie, registroAnvisa: conf.registro_anvisa, confere: conf.confere, em: conf.created_at } } : {}),
      };
    }),
  }));
}

/** Na primeira vez, grava as cirurgias de exemplo para o usuário ter por onde começar. */
async function semearExemplos() {
  for (const c of exemplos) {
    const { data, error } = await supabase.from("cirurgias").insert({
      codigo: c.id, paciente: c.paciente, convenio: c.convenio, procedimento: c.procedimento,
      cirurgiao: c.cirurgiao, anestesista: c.anestesista, data: dataIso(c.data),
    }).select("id").single();
    if (error) throw error;
    await inserirRegistros(data.id, c.registros);
  }
}

export async function inserirRegistros(cirurgiaId: string, registros: Registro[]) {
  const { error } = await supabase.from("registros").insert(registros.map((r) => ({
    cirurgia_id: cirurgiaId, descricao: r.descricao, categoria: r.categoria, preco_unit: r.precoUnit, esperado: r.esperado, qtd: r.qtd,
    etiqueta_lote: r.etiqueta?.lote ?? null, etiqueta_serie: r.etiqueta?.serie ?? null, etiqueta_registro: r.etiqueta?.registroAnvisa ?? null,
  })));
  if (error) throw error;
}

export const cirurgiasQuery = queryOptions({
  queryKey: ["cirurgias"],
  queryFn: async () => {
    const lista = await carregar();
    if (lista.length > 0) return lista;
    await semearExemplos();
    return carregar();
  },
});

export async function criarCirurgia(c: { codigo: string; paciente: string; convenio: string; procedimento: string; cirurgiao: string; anestesista: string; data: string }) {
  const { data, error } = await supabase.from("cirurgias").insert(c).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function salvarQuantidade(r: RegistroSalvo, doc: Documento, valor: number | null) {
  const qtd = { ...r.qtd };
  if (valor === null) delete qtd[doc]; else qtd[doc] = valor;
  const { error } = await supabase.from("registros").update({ qtd }).eq("id", r.id);
  if (error) throw error;
}

export async function salvarConferencia(registroId: string, c: Omit<Conferencia, "em">) {
  const { error } = await supabase.from("conferencias_etiqueta").insert({
    registro_id: registroId, lote: c.lote, serie: c.serie, registro_anvisa: c.registroAnvisa, confere: c.confere,
  });
  if (error) throw error;
}
