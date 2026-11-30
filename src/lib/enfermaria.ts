/** Cruzamento do prontuário na enfermaria (seguimento do paciente). */
export type DocEnfermaria = "Prescrição" | "Farmácia" | "Folha de enfermagem" | "Aprazamento com carimbo" | "Conta hospitalar";

export interface Medicacao {
  nome: string;
  /** Dose por aplicação, na mesma unidade do conteúdo da ampola (ex.: mg). */
  dose: number;
  /** Conteúdo de cada ampola/frasco. */
  conteudo: number;
  unidade: string;
  /** Intervalo prescrito em horas (12 = 12/12h). */
  intervaloHoras: number;
  dias: number;
  /** Preço por ampola (Brasíndice). */
  precoUnit: number;
  dispensadoFarmacia: number;
  registradoTecnica: number;
  /** Aplicações checadas no prontuário impresso com carimbo da técnica. */
  aprazadasComCarimbo: number;
  cobradoConta: number;
}

export const aplicacoesPorDia = (intervaloHoras: number) => Math.floor(24 / intervaloHoras);
export const ampolasPorAplicacao = (m: Pick<Medicacao, "dose" | "conteudo">) => Math.ceil(m.dose / m.conteudo);

/** Quantidade de ampolas que a prescrição gera: ampolas por dose × aplicações por dia × dias. */
export const quantidadePrescrita = (m: Pick<Medicacao, "dose" | "conteudo" | "intervaloHoras" | "dias">) =>
  ampolasPorAplicacao(m) * aplicacoesPorDia(m.intervaloHoras) * m.dias;

/** Só é faturável o que foi administrado e confirmado no aprazamento com carimbo. */
export const quantidadeFaturavel = (m: Medicacao) => Math.min(quantidadePrescrita(m), m.aprazadasComCarimbo * ampolasPorAplicacao(m));

export interface DivergenciaEnf { nome: string; documento: DocEnfermaria; esperado: number; registrado: number; mensagem: string }

export function cruzarMedicacao(m: Medicacao): DivergenciaEnf[] {
  const prescrito = quantidadePrescrita(m);
  const faturavel = quantidadeFaturavel(m);
  const confirmadas = m.aprazadasComCarimbo * ampolasPorAplicacao(m);
  const out: DivergenciaEnf[] = [];
  const add = (documento: DocEnfermaria, esperado: number, registrado: number, mensagem: string) => {
    if (registrado !== esperado) out.push({ nome: m.nome, documento, esperado, registrado, mensagem });
  };
  add("Farmácia", prescrito, m.dispensadoFarmacia, `Prescrição gera ${prescrito} amp., farmácia dispensou ${m.dispensadoFarmacia}`);
  add("Folha de enfermagem", prescrito, m.registradoTecnica, `Prescrição gera ${prescrito} amp., técnica registrou ${m.registradoTecnica}`);
  add("Aprazamento com carimbo", prescrito, confirmadas, `Prescrição gera ${prescrito} amp., prontuário confirma ${confirmadas} com carimbo`);
  add("Conta hospitalar", faturavel, m.cobradoConta, m.cobradoConta < faturavel
    ? `Administrado e confirmado ${faturavel} amp., conta cobra só ${m.cobradoConta}`
    : `Conta cobra ${m.cobradoConta} amp., mas só ${faturavel} têm aprazamento com carimbo`);
  return out;
}

/** Receita perdida: confirmado com carimbo e não cobrado. */
export const receitaPerdida = (m: Medicacao) => Math.max(0, quantidadeFaturavel(m) - m.cobradoConta) * m.precoUnit;
/** Risco de glosa: cobrado sem confirmação. */
export const riscoGlosa = (m: Medicacao) => Math.max(0, m.cobradoConta - quantidadeFaturavel(m)) * m.precoUnit;

export interface Exame { nome: string; solicitado: boolean; realizado: boolean; cobrado: boolean; preco: number }
export function checarExame(e: Exame): string | undefined {
  if (e.solicitado && e.realizado && !e.cobrado) return "Solicitado e realizado, mas não cobrado";
  if (e.cobrado && !e.solicitado) return "Cobrado sem solicitação na evolução/prescrição";
  if (e.solicitado && !e.realizado) return "Solicitado e sem resultado no prontuário";
  return undefined;
}

export interface Material { nome: string; liberadoFarmacia: number; registradoEnfermagem: number; cobradoConta: number; precoUnit: number }

export interface Internacao {
  id: string; paciente: string; convenio: string; leito: string; diagnostico: string; periodo: string;
  documentos: { nome: "Evoluções diárias" | "Prescrição" | "Folha de enfermagem" | "Folha da nutrição" | "Fisioterapia"; presente: boolean }[];
  medicacoes: Medicacao[]; exames: Exame[]; materiais: Material[];
}

export const internacoes: Internacao[] = [
  {
    id: "I-3104", paciente: "R. S. Almeida", convenio: "Unimed", leito: "Enf. 2 · Leito 12", diagnostico: "Pneumonia comunitária", periodo: "24/11 a 28/11/2026 (5 dias)",
    documentos: [
      { nome: "Evoluções diárias", presente: true }, { nome: "Prescrição", presente: true }, { nome: "Folha de enfermagem", presente: true },
      { nome: "Folha da nutrição", presente: true }, { nome: "Fisioterapia", presente: false },
    ],
    medicacoes: [
      { nome: "Ceftriaxona 1g", dose: 1000, conteudo: 1000, unidade: "mg", intervaloHoras: 12, dias: 5, precoUnit: 28.4, dispensadoFarmacia: 10, registradoTecnica: 10, aprazadasComCarimbo: 9, cobradoConta: 8 },
      { nome: "Dipirona 1g/2ml", dose: 1000, conteudo: 1000, unidade: "mg", intervaloHoras: 6, dias: 5, precoUnit: 3.1, dispensadoFarmacia: 20, registradoTecnica: 18, aprazadasComCarimbo: 18, cobradoConta: 18 },
      { nome: "Omeprazol 40mg", dose: 40, conteudo: 40, unidade: "mg", intervaloHoras: 24, dias: 5, precoUnit: 19.9, dispensadoFarmacia: 5, registradoTecnica: 5, aprazadasComCarimbo: 5, cobradoConta: 5 },
      { nome: "Enoxaparina 40mg", dose: 40, conteudo: 40, unidade: "mg", intervaloHoras: 24, dias: 5, precoUnit: 34.7, dispensadoFarmacia: 5, registradoTecnica: 5, aprazadasComCarimbo: 5, cobradoConta: 3 },
    ],
    exames: [
      { nome: "Hemograma completo", solicitado: true, realizado: true, cobrado: true, preco: 12 },
      { nome: "PCR", solicitado: true, realizado: true, cobrado: false, preco: 18 },
      { nome: "Raio-X de tórax", solicitado: true, realizado: true, cobrado: true, preco: 65 },
      { nome: "Hemocultura", solicitado: true, realizado: false, cobrado: false, preco: 48 },
    ],
    materiais: [
      { nome: "Equipo macrogotas", liberadoFarmacia: 10, registradoEnfermagem: 10, cobradoConta: 6, precoUnit: 9 },
      { nome: "Seringa 10ml", liberadoFarmacia: 30, registradoEnfermagem: 28, cobradoConta: 28, precoUnit: 1.2 },
      { nome: "Gelco 20G", liberadoFarmacia: 3, registradoEnfermagem: 3, cobradoConta: 3, precoUnit: 5.5 },
    ],
  },
];
