/**
 * Regra de arredondamento monetário da XEQ (BRL): meio para longe do zero (ROUND_HALF_UP),
 * igual ao round() de NUMERIC no PostgreSQL. Totais com 2 casas (centavos), preço unitário com 4.
 * toPrecision(15) descarta o ruído binário do float (1.005*100 = 100.49999…).
 */
function arredondar(valor: number, casas: number): number {
  if (!Number.isFinite(valor)) throw new RangeError("valor monetário inválido");
  const f = 10 ** casas;
  const r = Math.sign(valor) * Math.round(Number((Math.abs(valor) * f).toPrecision(15))) / f;
  return r === 0 ? 0 : r;
}
export const arredondarCentavos = (v: number) => arredondar(v, 2);
export const arredondarPrecoUnitario = (v: number) => arredondar(v, 4);
/** Soma exata em centavos inteiros: evita 0.1 + 0.2 = 0.30000000000000004. */
export const somarCentavos = (valores: number[]) =>
  valores.reduce((s, v) => s + Math.round(Number((v * 100).toPrecision(15))), 0) / 100;
