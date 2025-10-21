export interface OutboxStore<T> {
  add(event: T): void;
  pullBatch(max?: number): T[];
  markDelivered(event: T): void;
  pendingCount(): number;
  deliveredCount(): number;
}

export class InMemoryOutboxStore<T> implements OutboxStore<T> {
  private pending: T[] = [];
  private delivered: T[] = [];

  add(event: T): void {
    this.pending.push(event);
  }
  pullBatch(max?: number): T[] {
    if (this.pending.length === 0) return [];
    if (max === undefined || max <= 0) return [...this.pending];
    return this.pending.slice(0, max);
  }
  markDelivered(event: T): void {
    const idx = this.pending.indexOf(event);
    if (idx >= 0) {
      const [e] = this.pending.splice(idx, 1);
      this.delivered.push(e);
    } else {
      if (!this.delivered.includes(event)) {
        this.delivered.push(event);
      }
    }
  }
  pendingCount(): number {
    return this.pending.length;
  }
  deliveredCount(): number {
    return this.delivered.length;
  }
}
