export interface Store {
  hasBeenProcessed(trasferId: string): boolean;
  markAsProcessed(trasferId: string): void;
}

export class InMemoryIdempotencyStore implements Store {
  private readonly transferIdStore: Set<string> = new Set<string>();

  hasBeenProcessed(trasferId: string): boolean {
    return this.transferIdStore.has(trasferId);
  }
  markAsProcessed(trasferId: string): void {
    this.transferIdStore.add(trasferId);
  }
}
