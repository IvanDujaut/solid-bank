import { Money } from "./money";

export class Account {
  readonly id: string;
  readonly owner: string;
  readonly balance: Money;

  constructor(id: string, owner: string, balance: Money) {
    this.id = id;
    this.owner = owner;
    this.balance = balance;
  }

  deposit(_m: Money): void {
    throw new Error("Not implemented");
  }

  withdraw(_m: Money): void {
    throw new Error("Not implemented");
  }
}
