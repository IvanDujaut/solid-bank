import { expect } from "chai";
import { Money } from "../domain/money";
import { Account } from "../domain/account";

describe("Account", () => {
  const USD = (n: number) => Money.of(n, "USD");

  it("inicia con balance provisto", () => {
    const acc = new Account("acc-1", "Alice", USD(100));
    expect(acc.id).to.equal("acc-1");
    expect(acc.owner).to.equal("Alice");
    expect(acc.balance.equals(USD(100))).to.equal(true);
  });

  it("deposita montos positivos", () => {
    const acc = new Account("acc-1", "Alice", USD(0));
    acc.deposit(USD(50));
    expect(acc.balance.equals(USD(50))).to.equal(true);
  });

  it("rechaza depósitos ≤ 0", () => {
    const acc = new Account("acc-1", "Alice", USD(0));
    expect(() => acc.deposit(USD(0))).to.throw(/positive/i);
  });

  it("moneda del depósito debe coincidir con la cuenta", () => {
    const acc = new Account("acc-1", "Alice", USD(50));
    expect(() => acc.deposit(Money.of(10, "EUR"))).to.throw(/currency/i);
  });

  it("retira montos si hay fondos suficientes", () => {
    const acc = new Account("acc-1", "Alice", USD(100));
    acc.withdraw(USD(60));
    expect(acc.balance.equals(USD(40))).to.equal(true);
  });

  it("rechaza retiros que dejen balance negativo", () => {
    const acc = new Account("acc-1", "Alice", USD(50));
    expect(() => acc.withdraw(USD(60))).to.throw(/insufficient/i);
  });

  it("moneda del retiro debe coincidir con la cuenta", () => {
    const acc = new Account("acc-1", "Alice", USD(50));
    expect(() => acc.withdraw(Money.of(10, "EUR"))).to.throw(/currency/i);
  });
});
