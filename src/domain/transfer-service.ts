import { Account } from "./account";
import { Clock, SystemClock } from "./clock";
import { Money } from "./money";
import { OutboxStore } from "../infraestructure/outbox-store";
import { Store } from "./store";
import { TransferRecorded } from "./events";

export interface EventBus<E> {
  publish(event: E): void;
}

export class InMemoryEventBus<T> implements EventBus<T> {
  public events: T[] = [];
  publish(event: T): void {
    this.events.push(event);
  }
}

export class TransferService {
  constructor(
    private readonly bus?: EventBus<TransferRecorded>,
    private readonly clock: Clock = new SystemClock(),
    private readonly store?: Store,
    private readonly outbox?: OutboxStore<TransferRecorded>
  ) {}

  transfer(from: Account, to: Account, amount: Money, transferId?: string): void {
    if (this.store && transferId && this.store.hasBeenProcessed(transferId)) return;
    if (amount.currency !== from.balance.currency) throw new Error("currency mismatch");
    if (amount.currency !== to.balance.currency) throw new Error("currency mismatch");
    if (from.id === to.id) throw new Error("same account not allowed");

    from.withdraw(amount);
    to.deposit(amount);

    const event = {
      fromId: from.id,
      toId: to.id,
      amount,
      timestamp: this.clock.now(),
    };

    if (this.outbox) this.outbox.add(event);
    else if (this.bus) {
      // fallback legacy para no romper tests viejos (si no pasas outbox)
      try {
        this.bus.publish(event);
      } catch {
        /* best-effort */
      }
    }
    this.store && transferId && this.store.markAsProcessed(transferId);
  }
}
