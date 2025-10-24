import { randomUUID } from "crypto";
import { Clock, SystemClock } from "../domain/clock";
import { DeepReadonly } from "../types/deep-readonly";
import { deepFreeze } from "../types/deep-freeze";

type OutboxEnvelope<T> = {
  id: string; // eventId (UUID o counter)
  payload: DeepReadonly<T>; // TransferRecorded
  createdAt: number; // opcional (orden FIFO estable)
};

export interface OutboxStore<T> {
  add(payload: T): void;
  pullBatch(max?: number): OutboxEnvelope<T>[];
  markDelivered(id: string): void;
  pendingCount(): number;
  deliveredCount(): number;
}

type CloneFn<T> = (input: T) => T;

export class InMemoryOutboxStore<T> implements OutboxStore<T> {
  private pending: OutboxEnvelope<T>[] = [];
  private delivered: OutboxEnvelope<T>[] = [];

  constructor(
    private readonly clock: Clock = new SystemClock(),
    private readonly cloneFn?: CloneFn<T>
  ) {}
  
  private clone(input: T): T {
      if (this.cloneFn) return this.cloneFn(input);
      return JSON.parse(JSON.stringify(input));
    }

  /**
   * Adds a new payload to the outbox store.
   *
   * This method performs the following steps:
   * 1. Clones the provided payload to prevent aliasing with the caller.
   *    - If `structuredClone` is available (Node 18+), it uses that for cloning.
   *    - Otherwise, it falls back to a JSON roundtrip for cloning plain objects.
   * 2. Deep freezes the cloned payload to ensure strong immutability.
   * 3. Wraps the payload in an `OutboxEnvelope` with a unique ID and timestamp.
   * 4. Appends the envelope to the `pending` queue.
   *
   * @param payload - The payload to be added to the outbox store.
   */
  add(payload: T): void {
    const cloned: T = this.clone(payload);
    const frozen = deepFreeze(cloned) as DeepReadonly<T>;
    const envelope: OutboxEnvelope<T> = {
      id: crypto.randomUUID(),
      payload: frozen,
      createdAt: this.clock.now(),
    };
    this.pending.push(envelope);
  }

  pullBatch(max?: number): OutboxEnvelope<T>[] {
    if (this.pending.length === 0) return [];
    if (max === undefined || max <= 0) return [...this.pending];

    const batch = this.pending.slice(0, max);
    batch.sort((a, b) => a.createdAt - b.createdAt);
    return batch;
  }

  markDelivered(id: string): void {
    // mueve de PENDING a DELIVERED por id.
    const idx = this.pending.findIndex((envelope) => envelope.id === id);
    if (idx >= 0) {
      const [e] = this.pending.splice(idx, 1);
      this.delivered.push(e);
    }
  }
  pendingCount(): number {
    return this.pending.length;
  }
  deliveredCount(): number {
    return this.delivered.length;
  }
}
