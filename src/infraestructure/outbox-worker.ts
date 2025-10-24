import { OutboxStore } from "./outbox-store";
import { EventBus } from "../domain/transfer-service";
import { DeepReadonly } from "../types/deep-readonly";

type WorkerOptions = {
  batchSize?: number;          // por defecto procesa todos
  continueOnError?: boolean;   // true: fallo parcial no bloquea el resto
};

export class OutboxWorker<E> {
  constructor(
    private readonly outbox: OutboxStore<E>,
    private readonly bus: EventBus<DeepReadonly<E>>,
    private readonly opts: WorkerOptions = { batchSize: undefined, continueOnError: true }
  ) {}

  processPendingOnce(): void {
    const batch = this.outbox.pullBatch(this.opts.batchSize);

    for (const env of batch) {
      try {
        this.bus.publish(env.payload);
        this.outbox.markDelivered(env.id);
      } catch (err) {
        if (!this.opts.continueOnError) break; // opcional: corta el lote ante el 1º error
        // opcional: log/metric
      }
    }
  }
}