import { expect } from "chai";
import { Money } from "../domain/money";

describe("Money", () => {
  it("crea money con moneda y monto válidos", () => {
    const m = Money.of(100.25, "USD");
    expect(m.amount).to.equal(100.25);
    expect(m.currency).to.equal("USD");
  });

  it("es inmutable (operaciones devuelven nuevas instancias)", () => {
    const m1 = Money.of(50, "USD");
    const m2 = m1.add(Money.of(20, "USD"));
    expect(m1).to.not.equal(m2);
    expect(m1.amount).to.equal(50);
    expect(m2.amount).to.equal(70);
  });

  it("no permite sumar/restar monedas distintas", () => {
    const usd = Money.of(10, "USD");
    const eur = Money.of(5, "EUR");
    expect(() => usd.add(eur)).to.throw(/currency/i);
    expect(() => usd.subtract(eur)).to.throw(/currency/i);
  });

  it("normaliza escala a 2 decimales por defecto", () => {
    const m = Money.of(10.129, "USD"); // 10.13
    expect(m.amount).to.equal(10.13);
  });

  it("multiply respeta escala y redondeo half-up", () => {
    const m = Money.of(10, "USD").multiply(1.255); // 12.55
    expect(m.amount).to.equal(12.55);
  });

  it("equals y compareTo funcionan correctamente", () => {
    const a = Money.of(10, "USD");
    const b = Money.of(10.0, "USD");
    const c = Money.of(9.99, "USD");
    expect(a.equals(b)).to.equal(true);
    expect(a.equals(c)).to.equal(false);
    expect(a.compareTo(c)).to.be.greaterThan(0);
    expect(c.compareTo(a)).to.be.lessThan(0);
  });

  it("rechaza montos NaN o negativos en factoría", () => {
    expect(() => Money.of(Number.NaN as any, "USD")).to.throw(/amount/i);
    expect(() => Money.of(-1, "USD")).to.throw(/amount/i);
  });
});
