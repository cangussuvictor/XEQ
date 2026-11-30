export type Documento = "Descrição cirúrgica" | "Ficha anestésica" | "Farmácia" | "Ficha de enfermagem" | "OPME";
export const documentos: Documento[] = ["Descrição cirúrgica", "Ficha anestésica", "Farmácia", "Ficha de enfermagem", "OPME"];

export type Tipo = "OPME" | "Anestésico local" | "Medicação anestésica" | "Fio cirúrgico" | "Material de enfermagem";

/** Regras do hospital: quais documentos precisam registrar cada tipo de item no evento cirúrgico. */
export const regras: Record<Tipo, Documento[]> = {
  "OPME": ["OPME", "Descrição cirúrgica"],
  "Anestésico local": ["Descrição cirúrgica", "Farmácia"],
  "Medicação anestésica": ["Ficha anestésica", "Farmácia"],
  "Fio cirúrgico": ["Descrição cirúrgica", "Farmácia"],
  "Material de enfermagem": ["Ficha de enfermagem"],
};

export interface Registro {
  descricao: string;
  categoria: "Medicamentos" | "Materiais" | "OPME" | "Gases" | "Fios";
  precoUnit: number;
  /** Documentos que obrigatoriamente devem registrar o item. */
  esperado: Documento[];
  /** Quantidade registrada em cada documento (ausente = não registrado). */
  qtd: Partial<Record<Documento, number>>;
  /** OPME: dados da etiqueta guardada pela ala de OPME. */
  etiqueta?: Etiqueta;
}

export interface Etiqueta { lote: string; serie: string; registroAnvisa: string }
export type CampoEtiqueta = keyof Etiqueta;
export const camposEtiqueta: { campo: CampoEtiqueta; label: string }[] = [
  { campo: "lote", label: "Lote" }, { campo: "serie", label: "Série" }, { campo: "registroAnvisa", label: "Registro ANVISA" },
];

const norm = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Confere a etiqueta lida na foto com a registrada pela OPME (ignora espaços, pontos e traços). */
export function conferirEtiqueta(registrada: Etiqueta, lida: Etiqueta) {
  return camposEtiqueta.map(({ campo, label }) => ({
    campo, label, registrado: registrada[campo], lido: lida[campo],
    ok: norm(lida[campo]) === norm(registrada[campo]),
  }));
}

export interface Cirurgia {
  id: string; paciente: string; convenio: string; procedimento: string; cirurgiao: string; anestesista: string; data: string;
  registros: Registro[];
}

export interface Divergencia {
  descricao: string;
  documento: Documento;
  registrado: number;
  referencia: number;
  referenciaDoc: Documento;
  impacto: number;
  mensagem: string;
}

/** Cruza os documentos: a maior quantidade registrada é a referência; todo documento esperado com menos diverge. */
export function cruzar(r: Registro): Divergencia[] {
  let referenciaDoc: Documento | undefined;
  let referencia = 0;
  for (const d of documentos) {
    const q = r.qtd[d] ?? 0;
    if (q > referencia) { referencia = q; referenciaDoc = d; }
  }
  if (!referenciaDoc) return [];
  const ref = referenciaDoc;
  return r.esperado.filter((d) => (r.qtd[d] ?? 0) < referencia).map((d) => {
    const registrado = r.qtd[d] ?? 0;
    const mensagem = registrado === 0
      ? `${ref} registra ${referencia}, mas ${d} não registra o item`
      : `${ref} registra ${referencia}, mas ${d} registra só ${registrado}`;
    return { descricao: r.descricao, documento: d, registrado, referencia, referenciaDoc: ref, impacto: (referencia - registrado) * r.precoUnit, mensagem };
  });
}

export const divergenciasCirurgia = (c: Cirurgia) => c.registros.flatMap(cruzar);
export const impactoCirurgia = (c: Cirurgia) =>
  c.registros.reduce((s, r) => s + Math.max(0, ...cruzar(r).map((d) => d.impacto)), 0);

const R = (descricao: string, categoria: Registro["categoria"], precoUnit: number, esperado: Documento[] | Tipo, qtd: Registro["qtd"], etiqueta?: Etiqueta): Registro => ({
  descricao, categoria, precoUnit, esperado: typeof esperado === "string" ? regras[esperado] : esperado, qtd, ...(etiqueta ? { etiqueta } : {}),
});

export const cirurgias: Cirurgia[] = [
  { id: "S-2201", paciente: "M. A. Souza", convenio: "Bradesco Saúde", procedimento: "Colecistectomia videolaparoscópica", cirurgiao: "Dr. P. Ramos", anestesista: "Dra. C. Neves", data: "28/11/2026", registros: [
    R("Fentanil 50mcg/ml amp 2ml", "Medicamentos", 9.8, "Medicação anestésica", { "Farmácia": 2, "Ficha anestésica": 1 }),
    R("Bupivacaína 0,5% 20ml", "Medicamentos", 24, "Anestésico local", { "Farmácia": 1, "Ficha de enfermagem": 1 }),
    R("Trocater descartável 10mm", "Materiais", 380, ["Descrição cirúrgica", "Ficha de enfermagem"], { "Ficha de enfermagem": 2, "Descrição cirúrgica": 1 }),
    R("Fio Vicryl 2-0", "Fios", 48, "Fio cirúrgico", { "Farmácia": 3, "Descrição cirúrgica": 2 }),
    R("Seringa 10ml", "Materiais", 2.5, "Material de enfermagem", { "Farmácia": 6, "Ficha de enfermagem": 4 }),
    R("Propofol 1% 20ml", "Medicamentos", 18, "Medicação anestésica", { "Farmácia": 2, "Ficha anestésica": 2 }),
    R("Clipe de titânio (cartela)", "OPME", 410, "OPME", { "Descrição cirúrgica": 2, "OPME": 2, "Ficha de enfermagem": 2 }, { lote: "LT2311-045", serie: "CT88213", registroAnvisa: "80145110023" }),
  ]},
  { id: "S-2202", paciente: "A. P. Costa", convenio: "Amil", procedimento: "Artroplastia total de joelho", cirurgiao: "Dr. L. Teixeira", anestesista: "Dr. F. Moura", data: "28/11/2026", registros: [
    R("Prótese total de joelho", "OPME", 18500, "OPME", { "Descrição cirúrgica": 1, "OPME": 1, "Ficha de enfermagem": 1 }, { lote: "K24-7781", serie: "559012", registroAnvisa: "10345160561" }),
    R("Cimento ósseo", "OPME", 980, "OPME", { "OPME": 2, "Ficha de enfermagem": 2, "Descrição cirúrgica": 1 }, { lote: "BC0926A", serie: "—", registroAnvisa: "80117580088" }),
    R("Ropivacaína 0,75% 20ml", "Medicamentos", 42, "Medicação anestésica", { "Farmácia": 2, "Ficha anestésica": 1 }),
    R("Sevoflurano (ml)", "Gases", 4.2, "Medicação anestésica", { "Farmácia": 80, "Ficha anestésica": 50 }),
    R("Fio Vicryl 0", "Fios", 52, "Fio cirúrgico", { "Farmácia": 4, "Descrição cirúrgica": 4 }),
    R("Equipo de soro", "Materiais", 12, "Material de enfermagem", { "Farmácia": 2, "Ficha de enfermagem": 1 }),
    R("Gelco 20G", "Materiais", 6, "Material de enfermagem", { "Farmácia": 1, "Ficha de enfermagem": 1 }),
    R("Lâmina de serra oscilatória", "Materiais", 260, ["Descrição cirúrgica", "Ficha de enfermagem"], { "Ficha de enfermagem": 1 }),
  ]},
  { id: "S-2203", paciente: "J. R. Lima", convenio: "SulAmérica", procedimento: "Herniorrafia inguinal", cirurgiao: "Dra. B. Farias", anestesista: "Dra. C. Neves", data: "29/11/2026", registros: [
    R("Tela de polipropileno 15x15", "OPME", 690, "OPME", { "Descrição cirúrgica": 1, "OPME": 1, "Ficha de enfermagem": 1 }, { lote: "PP15-3320", serie: "TP450981", registroAnvisa: "10349000214" }),
    R("Fentanil 50mcg/ml amp 2ml", "Medicamentos", 9.8, "Medicação anestésica", { "Farmácia": 1, "Ficha anestésica": 1 }),
    R("Scalp 23G", "Materiais", 3, "Material de enfermagem", { "Farmácia": 1, "Ficha de enfermagem": 1 }),
    R("Lidocaína 2% 20ml", "Medicamentos", 11, "Anestésico local", { "Farmácia": 1, "Ficha de enfermagem": 1, "Descrição cirúrgica": 1 }),
  ]},
];
