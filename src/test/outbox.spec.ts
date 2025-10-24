import { Account } from "../domain/account";
import { assert } from "chai";
import { EventBus, TransferService } from "../domain/transfer-service";
import { FailingBus } from "./failing-bus";
import { FixedClock, ManualClock } from "./fixed-clock";
import { InMemoryOutboxStore } from "../infraestructure/outbox-store";
import { Money } from "../domain/money";
import { OutboxWorker } from "../infraestructure/outbox-worker";

import { TransferRecorded } from "../domain/events";
import { InMemoryIdempotencyStore } from "../domain/store";
import { cloneTransferRecorded } from "./support/clone-transfer-recorded";

class HealthyBus<E> implements EventBus<E> {
  public events: E[] = [];
  publish(e: E) {
    this.events.push(e);
  }
}

class FlakyBus<T> implements EventBus<T> {
  public events: T[] = [];
  public calls = 0;
  publish(e: T) {
    this.calls++;
    if (this.calls === 1) {
      throw new Error("temporary outage");
    }
    this.events.push(e);
  }
}

describe("Outbox pattern", () => {
  const USD = (n: number) => Money.of(n, "USD");

  it("con bus sano: la transferencia persiste en outbox y el worker publica -> outbox vacío y 1 evento", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(20));
    const bus = new HealthyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);

    // ACT
    svc.transfer(from, to, USD(30));

    // Assert intermedio: negocio aplicado y evento en PENDING; aún nada publicado
    assert.isTrue(from.balance.equals(USD(70)));
    assert.isTrue(to.balance.equals(USD(50)));
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.events, 0);

    // ACT 2: el worker procesa los pendientes una vez
    worker.processPendingOnce();

    // ASSERT final: se publicó 1 evento, y el outbox quedó sin pendientes
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 1);
    assert.lengthOf(bus.events, 1);

    // Sanity sobre el evento (IDs/amount)
    const ev = bus.events[0] as TransferRecorded;
    assert.equal(ev.fromId, "A");
    assert.equal(ev.toId, "B");
    assert.isTrue(ev.amount.equals(USD(30)));
  });
  it("si el bus falla, el evento queda pendiente en el outbox (no se pierde).", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const bus = new FailingBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);

    // ACT
    svc.transfer(from, to, USD(10));

    // ASSERT intermedio: negocio aplicado y evento en PENDING; aún nada publicado
    assert.isTrue(from.balance.equals(USD(40)));
    assert.isTrue(to.balance.equals(USD(10)));
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.calls, 0);

    // ACT 2: el worker procesa los pendientes una vez
    worker.processPendingOnce();

    // ASSERT final: se intentó publicar 1 vez, el outbox sigue con 1 pendiente y 0 entregados
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.calls, 1);
  });
  it("recuperación: el worker entrega lo pendiente cuando el bus se recupera", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const bus = new FlakyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);

    // ACT 1: ejecutar transferencia (escribe en outbox)
    svc.transfer(from, to, USD(10));

    // ASSERT 1 (intermedio): negocio aplicado y 1 pendiente
    assert.isTrue(from.balance.equals(USD(40)));
    assert.isTrue(to.balance.equals(USD(10)));
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.events, 0);
    assert.equal(bus.calls, 0);

    // ACT 2: primera pasada del worker (bus falla)
    worker.processPendingOnce();

    // ASSERT 2: sigue pendiente, sin entregas; hubo 1 intento
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.events, 0);
    assert.equal(bus.calls, 1);

    // ACT 3: segunda pasada del worker (bus ya “recuperado”)
    worker.processPendingOnce();

    // ASSERT 3 (final): pendiente=0, delivered=1, bus recibió 1 evento; 2 intentos en total
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 1);
    assert.lengthOf(bus.events, 1);
    assert.equal(bus.calls, 2);

    // Sanity del evento publicado
    const ev = bus.events[0] as TransferRecorded;
    assert.equal(ev.fromId, "A");
    assert.equal(ev.toId, "B");
    assert.isTrue(ev.amount.equals(USD(10)));
  });
  it("Worker idempotente: correr dos veces no duplica entregas", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(20));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const bus = new HealthyBus<TransferRecorded>();
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);

    // ACT
    svc.transfer(from, to, USD(30));
    worker.processPendingOnce();

    // ASSERT 1
    assert.isTrue(from.balance.equals(USD(70)));
    assert.isTrue(to.balance.equals(USD(50)));
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 1);
    assert.lengthOf(bus.events, 1);

    // ASSERT 2
    worker.processPendingOnce();
    assert.equal(outbox.deliveredCount(), 1);
    assert.lengthOf(bus.events, 1);
    
    // ASSERT 3
    worker.processPendingOnce();
    assert.equal(outbox.deliveredCount(), 1);
    assert.lengthOf(bus.events, 1);
  });
  it("markDelivered por ID (no por referencia)", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    svc.transfer(from, to, USD(30));
    const [env] = outbox.pullBatch(1);

    // ACT
    const fake = { id: env.id, payload: { ...env.payload } };
    outbox.markDelivered(fake.id);

    // ASSERT
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 1);
  });
  it("Flaky + idempotencia: reintento no duplica", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const bus = new FlakyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);

    // ACT 1
    svc.transfer(from, to, USD(10));
    worker.processPendingOnce();

    // ASSERT 1
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.events, 0);
    assert.equal(bus.calls, 1);

    // ACT 2
    worker.processPendingOnce();

    // ASSERT 2
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 1);
    assert.lengthOf(bus.events, 1);
    assert.equal(bus.calls, 2);
  });
  it("unicidad de id en alta frecuencia", () => {
    // ARRANGE
    const fixedNow = 1710000000000;
    const clock = new FixedClock(fixedNow);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);

    // ACT
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    const batch = outbox.pullBatch();
    const ids = batch.map((e) => e.id);

    // ASSERT
    assert.equal(outbox.pendingCount(), 3);
    assert.equal(new Set(ids).size, 3);
  });
  it("consistencia createdAt-id", () => {
    // ARRANGE
    const fixedNow = 1710000000000;
    const clock = new FixedClock(fixedNow);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);

    // ACT
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    const [env] = outbox.pullBatch(1);

    // ASSERT
    assert.equal(env.createdAt, fixedNow);
    const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    assert.match(env.id, uuidV4);
  });
  it("retorna en el mismo orden de inserción aunque los timestamps sean iguales o muy cercanos.", () => {
    // ARRANGE
    const fixedNow = 1710000000000;
    const clock = new FixedClock(fixedNow);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);

    // ACT
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });

    // ASSERT
    const insertedIds: string[] = outbox.pullBatch().map(e => e.id);
    const againIds: string[]    = outbox.pullBatch().map(e => e.id);
    assert.equal(new Set(insertedIds).size, 3);
    assert.equal(new Set(againIds).size, 3);
    assert.equal(outbox.pendingCount(), 3);
    assert.deepEqual(againIds, insertedIds);
  });
  it("pullBatch no consume ni altera los pendientes", () => {
    // ARRANGE
    const fixedNow = 1710000000000;
    const clock = new FixedClock(fixedNow);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });

    // ACT
    const env1 = outbox.pullBatch();
    const env2 = outbox.pullBatch();

    // ASSERT 1
    assert.lengthOf(env1, 2);
    assert.lengthOf(env2, 2);
    assert.equal(outbox.pendingCount(), 2);
    assert.notStrictEqual(env1, env2);

    // ASSERT 2
    const originalFirstId = env1[0].id;
    env1.splice(0, 1);
    assert.equal(outbox.pendingCount(), 2);
    assert.equal(outbox.pullBatch()[0].id, originalFirstId);
  });
  it("pullBatch respeta el límite max y mantiene FIFO", () => {
    // ARRANGE
    const clock = new ManualClock(1000);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });

    // ACT
    const b1 = outbox.pullBatch(1);
    const b2 = outbox.pullBatch(2);
    const env1 = outbox.pullBatch();

    // ASSERT
    assert.lengthOf(b1, 1);
    assert.lengthOf(b2, 2);
    assert.equal(outbox.pendingCount(), 2);
    assert.deepEqual(
      b2.map((e) => e.id),
      env1.map((e) => e.id)
    );
    assert.equal(b1[0].id, env1[0].id);
  });
  it("markDelivered(id) es idempotente", () => {
    // ARRANGE
    const clock = new ManualClock(1000);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    const [enveloper] = outbox.pullBatch();
    const id = enveloper.id;

    // ACT
    outbox.markDelivered(id);
    outbox.markDelivered(id);

    // ASSERT
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 1);
    assert.doesNotThrow(() => outbox.markDelivered(id));
  });
  it("markDelivered(id) con ID desconocido no altera el estado", () => {
    // ARRANGE
    const clock = new ManualClock(1000);
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });

    // ACT
    outbox.markDelivered("uuid-inexistente");

    // ASSERT
    assert.equal(outbox.pendingCount(), 1)
    assert.equal(outbox.deliveredCount(), 0)
    assert.doesNotThrow(() => outbox.markDelivered("uuid-inexistente"));
  })
  it("worker procesa un lote con fallo parcial sin bloquear otros eventos", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const bus = new FlakyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);

    // ACT 1
    svc.transfer(from, to, USD(10));
    svc.transfer(from, to, USD(10));
    svc.transfer(from, to, USD(10));
    const [env1, env2, env3] = outbox.pullBatch();
    worker.processPendingOnce();
    const stillPending = outbox.pullBatch().map(e => e.id);

    // ASSERT
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 2);
    assert.lengthOf(bus.events, 2);
    assert.equal(bus.calls, 3);
    assert.sameMembers(stillPending, [env1.id]);
  })
  it("TransferService con outbox y sin bus no publica directo", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(50));
    const to = new Account("B", "Bob", USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    
    // ACT
    svc.transfer(from, to, USD(10));
    
    // ASSERT
    assert.equal(outbox.pendingCount(), 1);
    assert.equal(outbox.deliveredCount(), 0);
    assert.isTrue(from.balance.equals(USD(40)));
    assert.isTrue(to.balance.equals(USD(10)));
  })
  it("publica en orden FIFO end-to-end", () => {
    // ARRANGE
    const from = new Account("A","Alice", USD(100));
    const to   = new Account("B","Bob",   USD(0));
    const bus = new HealthyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);
  
    // ACT
    svc.transfer(from, to, USD(10));
    svc.transfer(from, to, USD(20));
    svc.transfer(from, to, USD(30));
  
    worker.processPendingOnce();
  
    // ASSERT
    assert.deepEqual(
      bus.events.map(e => e.amount.amount),
      [10, 20, 30]
    );
  });
  it("errores de negocio no escriben en el outbox", () => {
    // ARRANGE
    const from = new Account("A","Alice", USD(5));
    const to   = new Account("B","Bob",   USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    
    // ACT
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
  
    // ASSERT
    assert.throws(() => svc.transfer(from, to, USD(10)), /insufficient/i);
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 0);
    assert.isTrue(from.balance.equals(USD(5)));
    assert.isTrue(to.balance.equals(USD(0)));
  });
  it("idempotencia de operación: mismo transferId no duplica en outbox", () => {
    // ARRANGE
    const from = new Account("A","Alice", USD(100));
    const to   = new Account("B","Bob",   USD(0));
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const store = new InMemoryIdempotencyStore();
    const svc = new TransferService(undefined as any, undefined as any, store, outbox);
  
    // ACT
    svc.transfer(from, to, USD(10), "t-1");
    svc.transfer(from, to, USD(10), "t-1");
  
    // ASSERT
    assert.equal(outbox.pendingCount(), 1);
  });
  it("pullBatch con max<=0 retorna todos (política explícita)", () => {
    // ARRANGE
    const from = new Account("A","Alice", USD(100));
    const to   = new Account("B","Bob",   USD(0));
    const clock = new FixedClock(1);
    const outbox = new InMemoryOutboxStore<TransferRecorded>(clock, cloneTransferRecorded);
    
    // ACT
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
    outbox.add({ fromId: from.id, toId: to.id, amount: USD(10), timestamp: clock.now() });
  
    // ASSERT
    assert.lengthOf(outbox.pullBatch(0), 2);
    assert.lengthOf(outbox.pullBatch(-1), 2);
    assert.equal(outbox.pendingCount(), 2);
  });
  it("worker sobre outbox vacío no hace nada", () => {
    // ARRANGE
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const bus = new HealthyBus<TransferRecorded>();
    const worker = new OutboxWorker(outbox, bus);
    
    // ACT
    worker.processPendingOnce();
  
    // ASSERT
    assert.equal(outbox.pendingCount(), 0);
    assert.equal(outbox.deliveredCount(), 0);
    assert.lengthOf(bus.events, 0);
  });
  it("el worker publica exactamente el payload encolado (sin mutarlo)", () => {
    // ARRANGE
    const from = new Account("A","Alice", USD(50));
    const to   = new Account("B","Bob",   USD(0));
    const bus = new HealthyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);
  
    svc.transfer(from, to, USD(10));
    const [env] = outbox.pullBatch(1);
    const snapshot = JSON.parse(JSON.stringify(env.payload)); // deep copy para comparar
  
    // ACT
    worker.processPendingOnce();
  
    // ASSERT
    assert.lengthOf(bus.events, 1);
    assert.deepEqual(bus.events[0], snapshot);
  });
  it("payload en outbox es inmutable: mutar el payload del batch lanza y NO altera lo publicado", () => {
    // ARRANGE
    const from = new Account("A","Alice", USD(50));
    const to   = new Account("B","Bob",   USD(0));
    const bus = new HealthyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>(undefined as any, cloneTransferRecorded);
    const svc = new TransferService(undefined as any, undefined as any, undefined, outbox);
    const worker = new OutboxWorker(outbox, bus);
  
    // ACT
    svc.transfer(from, to, USD(10));
    const [env] = outbox.pullBatch(1);
  
    // ASSERT 1 - ERROR
    assert.throws(() => {
      (env.payload as any).amount = Money.of(999, "USD");
    }, TypeError);
  
    // ACT 2
    worker.processPendingOnce();
  
    // ASSERT 2 - NO ALTERADO
    assert.lengthOf(bus.events, 1);
    assert.isTrue(bus.events[0].amount.equals(USD(10)));
  });
});
