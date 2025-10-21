import { OutboxStore } from "./outbox-store";

export class OutboxWorker<T> {
  constructor(
    private readonly outbox: OutboxStore<T>, 
    private readonly bus: { publish(e: T): void }
  ) {}

  processPendingOnce(): void {
    const batch = this.outbox.pullBatch(); // todos o un subset
    for (const e of batch) {
      try {
        this.bus.publish(e);
        this.outbox.markDelivered(e);
      } catch {
        // no marcar; se reintentará en la próxima pasada
      }
    }
  }
}
