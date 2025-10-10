import { Account } from "./account";
import { Money } from "./money";
import { TransferRecorded } from "./events";

export interface EventBus<T> {
  publish(event: T): void;
}

export class InMemoryEventBus<T> implements EventBus<T> {
  public events: T[] = [];
  publish(event: T): void {
    this.events.push(event);
  }
}

export class TransferService {
  constructor(private readonly bus: EventBus<TransferRecorded>) {}

  transfer(from: Account, to: Account, amount: Money): void {
    if (amount.currency !== from.balance.currency) throw new Error("currency mismatch");
    if (amount.currency !== to.balance.currency) throw new Error("currency mismatch");
    if (from.id === to.id) throw new Error("same account not allowed");

    from.withdraw(amount);
    to.deposit(amount);

    const event = { fromId: from.id, toId: to.id, amount, timestamp: Date.now() };
    try {
      this.bus.publish(event);
    } catch (error) {
      console.error("Failed to publish event", error);
    }
  }
}
