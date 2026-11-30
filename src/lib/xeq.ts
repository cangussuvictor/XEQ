export type Fonte = "Prontuário médico" | "Enfermagem" | "Farmácia" | "OPME";
export type Categoria = "Fios" | "Gases" | "Diárias" | "Medicamentos" | "Materiais" | "OPME" | "Taxas";
export type Setor = "Bloco cirúrgico" | "Enfermaria";

export interface Item {
  descricao: string;
  categoria: Categoria;
  setor: Setor;
  fonte: Fonte;
  qtdUsada: number;
  qtdCobrada: number;
  precoUnit: number; // preço tabela convênio
  custoUnit: number; // custo hospital
}

export interface Conta {
  id: string;
  paciente: string;
  convenio: string;
  procedimento: string;
  dias: number;
  itens: Item[];
}

const I = (
  descricao: string, categoria: Categoria, setor: Setor, fonte: Fonte,
  qtdUsada: number, qtdCobrada: number, precoUnit: number, custoUnit: number,
): Item => ({ descricao, categoria, setor, fonte, qtdUsada, qtdCobrada, precoUnit, custoUnit });

export const contas: Conta[] = [
  { id: "C-1042", paciente: "M. A. Souza", convenio: "Bradesco Saúde", procedimento: "Colecistectomia videolaparoscópica", dias: 2, itens: [
    I("Fio Vicryl 2-0", "Fios", "Bloco cirúrgico", "Prontuário médico", 3, 2, 48, 22),
    I("Fio Nylon 3-0", "Fios", "Bloco cirúrgico", "Enfermagem", 2, 2, 19, 8),
    I("CO₂ medicinal (h)", "Gases", "Bloco cirúrgico", "Enfermagem", 1.5, 1, 120, 40),
    I("Oxigênio (h)", "Gases", "Enfermaria", "Enfermagem", 10, 6, 14, 5),
    I("Diária enfermaria", "Diárias", "Enfermaria", "Enfermagem", 2, 2, 780, 520),
    I("Cefazolina 1g", "Medicamentos", "Bloco cirúrgico", "Farmácia", 2, 1, 32, 11),
    I("Dipirona 1g", "Medicamentos", "Enfermaria", "Farmácia", 6, 4, 6, 1.5),
    I("Clipe de titânio (cartela)", "OPME", "Bloco cirúrgico", "OPME", 2, 1, 410, 190),
    I("Taxa de sala (h)", "Taxas", "Bloco cirúrgico", "Prontuário médico", 2, 2, 650, 380),
  ]},
  { id: "C-1043", paciente: "J. R. Lima", convenio: "SulAmérica", procedimento: "Colecistectomia videolaparoscópica", dias: 1, itens: [
    I("Fio Vicryl 2-0", "Fios", "Bloco cirúrgico", "Prontuário médico", 2, 2, 48, 22),
    I("Fio Nylon 3-0", "Fios", "Bloco cirúrgico", "Enfermagem", 2, 1, 19, 8),
    I("CO₂ medicinal (h)", "Gases", "Bloco cirúrgico", "Enfermagem", 1, 1, 120, 40),
    I("Diária enfermaria", "Diárias", "Enfermaria", "Enfermagem", 1, 1, 780, 520),
    I("Cefazolina 1g", "Medicamentos", "Bloco cirúrgico", "Farmácia", 1, 1, 32, 11),
    I("Ondansetrona 4mg", "Medicamentos", "Enfermaria", "Farmácia", 3, 0, 18, 4),
    I("Clipe de titânio (cartela)", "OPME", "Bloco cirúrgico", "OPME", 1, 1, 410, 190),
    I("Taxa de sala (h)", "Taxas", "Bloco cirúrgico", "Prontuário médico", 1.5, 1.5, 650, 380),
  ]},
  { id: "C-1044", paciente: "A. P. Costa", convenio: "Amil", procedimento: "Artroplastia total de joelho", dias: 4, itens: [
    I("Fio Vicryl 0", "Fios", "Bloco cirúrgico", "Prontuário médico", 4, 3, 52, 24),
    I("Grampeador de pele", "Materiais", "Bloco cirúrgico", "Enfermagem", 1, 1, 160, 70),
    I("Oxigênio (h)", "Gases", "Enfermaria", "Enfermagem", 24, 12, 14, 5),
    I("Sevoflurano (ml)", "Gases", "Bloco cirúrgico", "Farmácia", 80, 50, 4.2, 1.6),
    I("Diária enfermaria", "Diárias", "Enfermaria", "Enfermagem", 4, 3, 780, 520),
    I("Enoxaparina 40mg", "Medicamentos", "Enfermaria", "Farmácia", 4, 2, 45, 16),
    I("Cefazolina 1g", "Medicamentos", "Bloco cirúrgico", "Farmácia", 3, 3, 32, 11),
    I("Prótese total de joelho", "OPME", "Bloco cirúrgico", "OPME", 1, 1, 18500, 11200),
    I("Cimento ósseo", "OPME", "Bloco cirúrgico", "OPME", 2, 1, 980, 420),
    I("Taxa de sala (h)", "Taxas", "Bloco cirúrgico", "Prontuário médico", 3, 2.5, 650, 380),
  ]},
  { id: "C-1045", paciente: "L. F. Martins", convenio: "Unimed", procedimento: "Artroplastia total de joelho", dias: 3, itens: [
    I("Fio Vicryl 0", "Fios", "Bloco cirúrgico", "Prontuário médico", 3, 3, 52, 24),
    I("Grampeador de pele", "Materiais", "Bloco cirúrgico", "Enfermagem", 1, 0, 160, 70),
    I("Oxigênio (h)", "Gases", "Enfermaria", "Enfermagem", 16, 16, 14, 5),
    I("Sevoflurano (ml)", "Gases", "Bloco cirúrgico", "Farmácia", 70, 70, 4.2, 1.6),
    I("Diária enfermaria", "Diárias", "Enfermaria", "Enfermagem", 3, 3, 780, 520),
    I("Enoxaparina 40mg", "Medicamentos", "Enfermaria", "Farmácia", 3, 3, 45, 16),
    I("Prótese total de joelho", "OPME", "Bloco cirúrgico", "OPME", 1, 1, 18500, 11200),
    I("Cimento ósseo", "OPME", "Bloco cirúrgico", "OPME", 1, 1, 980, 420),
    I("Taxa de sala (h)", "Taxas", "Bloco cirúrgico", "Prontuário médico", 2.5, 2.5, 650, 380),
  ]},
  { id: "C-1046", paciente: "R. S. Alves", convenio: "Bradesco Saúde", procedimento: "Pneumonia — internação clínica", dias: 6, itens: [
    I("Oxigênio (h)", "Gases", "Enfermaria", "Enfermagem", 96, 60, 14, 5),
    I("Diária enfermaria", "Diárias", "Enfermaria", "Enfermagem", 6, 5, 780, 520),
    I("Ceftriaxona 1g", "Medicamentos", "Enfermaria", "Farmácia", 12, 10, 28, 9),
    I("Nebulização", "Taxas", "Enfermaria", "Enfermagem", 18, 9, 22, 6),
    I("Equipo de soro", "Materiais", "Enfermaria", "Enfermagem", 6, 4, 12, 3),
  ]},
];

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Valor não cobrado de um item: (usado − cobrado) × preço, nunca negativo. */
export const perdaItem = (i: Item) => Math.max(0, i.qtdUsada - i.qtdCobrada) * i.precoUnit;
export const faturado = (c: Conta) => c.itens.reduce((s, i) => s + i.qtdCobrada * i.precoUnit, 0);
export const perdaConta = (c: Conta) => c.itens.reduce((s, i) => s + perdaItem(i), 0);
export const custoConta = (c: Conta) => c.itens.reduce((s, i) => s + i.qtdUsada * i.custoUnit, 0);

export interface CustoProcedimento {
  procedimento: string;
  casos: number;
  custoMedio: number;
  porCategoria: Record<string, number>;
  insumos: { descricao: string; categoria: Categoria; qtdMedia: number; custoMedio: number }[];
  diasMedios: number;
  pacoteSugerido: number;
}

/** Custo médio por procedimento a partir do que foi USADO (não do cobrado). Pacote = custo × (1 + margem). */
export function custosPorProcedimento(lista: Conta[], margem = 0.25): CustoProcedimento[] {
  const grupos = new Map<string, Conta[]>();
  for (const c of lista) grupos.set(c.procedimento, [...(grupos.get(c.procedimento) ?? []), c]);
  return [...grupos.entries()].map(([procedimento, cs]) => {
    const n = cs.length;
    const porCategoria: Record<string, number> = {};
    const insumos = new Map<string, { categoria: Categoria; qtd: number; custo: number }>();
    for (const c of cs) for (const i of c.itens) {
      porCategoria[i.categoria] = (porCategoria[i.categoria] ?? 0) + (i.qtdUsada * i.custoUnit) / n;
      const cur = insumos.get(i.descricao) ?? { categoria: i.categoria, qtd: 0, custo: 0 };
      cur.qtd += i.qtdUsada; cur.custo += i.qtdUsada * i.custoUnit;
      insumos.set(i.descricao, cur);
    }
    const custoMedio = cs.reduce((s, c) => s + custoConta(c), 0) / n;
    return {
      procedimento, casos: n, custoMedio, porCategoria,
      diasMedios: cs.reduce((s, c) => s + c.dias, 0) / n,
      insumos: [...insumos.entries()].map(([descricao, v]) => ({ descricao, categoria: v.categoria, qtdMedia: v.qtd / n, custoMedio: v.custo / n })),
      pacoteSugerido: custoMedio * (1 + margem),
    };
  });
}
