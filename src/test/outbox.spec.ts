import { Account } from "../domain/account";
import { EventBus, TransferService } from "../domain/transfer-service";
import { Money } from "../domain/money";
import { TransferRecorded } from "../domain/events";
import { InMemoryOutboxStore } from "../infraestructure/outbox-store";
import { OutboxWorker } from "../infraestructure/outbox-worker";
import { assert } from "chai";
import { FailingBus } from "./failing-bus";

class HealthyBus<T> implements EventBus<T> {
  public events: T[] = [];
  publish(e: T) {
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

  it("con bus sano: la transferencia persiste en outbox y el worker ublica -> outbox vacío y 1 evento", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(20));
    const bus = new HealthyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>();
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
    const outbox = new InMemoryOutboxStore<TransferRecorded>();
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
    const to   = new Account("B", "Bob",   USD(0));
    const bus  = new FlakyBus<TransferRecorded>();
    const outbox = new InMemoryOutboxStore<TransferRecorded>();
    const svc  = new TransferService(undefined as any, undefined as any, undefined, outbox);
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
});
