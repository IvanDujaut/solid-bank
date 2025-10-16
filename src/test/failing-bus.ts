import { EventBus } from "../domain/transfer-service";

export class FailingBus<T> implements EventBus<T> {
  public calls: T[] = [];
  publish(event: T): void {
    this.calls.push(event);
    throw new Error("Failed to publish event");
  }
}
