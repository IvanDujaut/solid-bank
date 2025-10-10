import { Money } from "./money";

export class Account {
  private _balance: Money;
  private readonly _currency: string;

  constructor(public readonly id: string, public readonly owner: string, openingBalance: Money) {
    this._balance = openingBalance;
    this._currency = openingBalance.currency;
  }

  get balance(): Money {
    return this._balance;
  }

  deposit(m: Money): void {
    this.assertPositive(m);
    this.assertSameCurrency(m);

    const updated = this._balance.add(m);
    this._balance = updated;
  }

  withdraw(m: Money): void {
    this.assertPositive(m);
    this.assertSameCurrency(m);
    if (this._balance.compareTo(m) < 0) throw new Error("insufficient funds");

    const updated = this._balance.subtract(m);
    this._balance = updated;
  }

  private assertPositive(m: Money): void {
    if (m.amount <= 0) throw new Error("Amount deposited must be positive");
  }

  private assertSameCurrency(m: Money): void {
    if (m.currency !== this._currency) throw new Error("currency mismatch");
  }
}
