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

  transfer(_from: Account, _to: Account, _amount: Money): void {
    throw new Error("Not implemented");
  }
}
