import { describe, expect, it } from "vitest";
import { arredondarCentavos, arredondarPrecoUnitario, somarCentavos } from "@/modules/shared/dinheiro";

describe("regra de arredondamento monetário", () => {
  it("arredonda meio centavo para cima, sem ruído de float", () => {
    expect(arredondarCentavos(1.005)).toBe(1.01);
    expect(arredondarCentavos(46999.465)).toBe(46999.47);
    expect(arredondarCentavos(0.1 + 0.2)).toBe(0.3);
  });
  it("preço unitário mantém 4 casas", () => expect(arredondarPrecoUnitario(12.34565)).toBe(12.3457));
  it("rejeita valor não numérico", () => expect(() => arredondarCentavos(Number.NaN)).toThrow());
  it("soma em centavos inteiros", () => expect(somarCentavos([0.1, 0.2, 46999.17])).toBe(46999.47));
});
