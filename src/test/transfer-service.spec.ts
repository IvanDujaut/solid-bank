import { Account } from "../domain/account";
import { assert, expect } from "chai";
import { FailingBus } from "./failing-bus";
import { FixedClock } from "./fixed-clock";
import { InMemoryIdempotencyStore } from "../domain/store";
import { Money } from "../domain/money";
import { SystemClock } from "../domain/clock";
import { TransferRecorded } from "../domain/events";
import { TransferService, InMemoryEventBus } from "../domain/transfer-service";

describe("TransferService", () => {
  const USD = (n: number) => Money.of(n, "USD");

  it("transfiere de A a B de forma atómica y registra evento", () => {
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    svc.transfer(from, to, USD(30));

    expect(from.balance.equals(USD(70))).to.equal(true);
    expect(to.balance.equals(USD(50))).to.equal(true);
    expect(bus.events).to.have.length(1);
    const ev = bus.events[0] as TransferRecorded;
    expect(ev.fromId).to.equal("A");
    expect(ev.toId).to.equal("B");
    expect(ev.amount.equals(USD(30))).to.equal(true);
    expect(typeof ev.timestamp).to.equal("number");
  });

  it("si falla el retiro, no hay depósito ni evento", () => {
    const from = new Account("A", "Alice", USD(10));
    const to = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    expect(() => svc.transfer(from, to, USD(30))).to.throw(/insufficient/i);
    expect(from.balance.equals(USD(10))).to.equal(true);
    expect(to.balance.equals(USD(20))).to.equal(true);
    expect(bus.events).to.have.length(0);
  });

  it("requiere misma moneda en cuentas y monto", () => {
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", Money.of(0, "EUR"));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    expect(() => svc.transfer(from, to, USD(10))).to.throw(/currency/i);
  });

  it("usa el Clock inyectado para setear el timestamp del evento", () => {
    const fixedNow = 1710000000000;
    const clock = new FixedClock(fixedNow);
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus, clock);
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(0));

    svc.transfer(from, to, USD(10));

    expect(bus.events).to.have.length(1);
    const ev = bus.events[0] as TransferRecorded;
    expect(ev.timestamp).to.equal(fixedNow);
    expect(ev.fromId).to.equal("A");
    expect(ev.toId).to.equal("B");
    expect(ev.amount.equals(USD(10))).to.equal(true);
  });

  it("rechazar la transferencia si el currency a transferir no coincide con el currency de la cuenta de salida", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(30));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);
    const amountToTransfer = Money.of(10, "EUR");

    //ACT - ASSERT
    assert.throw(() => svc.transfer(from, to, amountToTransfer), /currency/i);
    assert.lengthOf(bus.events, 0);
    assert.isTrue(from.balance.equals(USD(100)));
    assert.isTrue(to.balance.equals(USD(30)));
  });

  it("rechazar la transferencia si el currency a transferir no coincide con el currency de la cuenta de destino", () => {
    //ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", Money.of(30, "EUR"));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    //ACT - ASSERT
    assert.throw(() => svc.transfer(from, to, USD(10)), /currency/i);
    assert.lengthOf(bus.events, 0);
    assert.isTrue(from.balance.equals(USD(100)));
    assert.isTrue(to.balance.equals(Money.of(30, "EUR")));
  });

  it("un fallo al publicar el evento de transferencia no invalida una transferencia que ya retiró y depositó con éxito", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(10));
    const bus = new FailingBus<TransferRecorded>();
    const svc = new TransferService(bus);

    // ACT - ASSERT
    assert.doesNotThrow(() => svc.transfer(from, to, USD(30)));
    assert.lengthOf(bus.calls, 1);
    assert.isTrue(from.balance.equals(USD(70)));
    assert.isTrue(to.balance.equals(USD(40)));
  });

  it("reintos de transferencia con el mismo transferId no duplica efectos", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const clock = new SystemClock();
    const store = new InMemoryIdempotencyStore();
    const svc = new TransferService(bus, clock, store);
    const tid1 = "t-1";

    // ACT
    svc.transfer(from, to, USD(30), tid1);
    svc.transfer(from, to, USD(30), tid1);

    // ASSERT
    assert.lengthOf(bus.events, 1);
    assert.isTrue(from.balance.equals(USD(70)));
    assert.isTrue(to.balance.equals(USD(50)));
  });

  it("ejecutar movimientos de cuentas siempre y cuando transferId sea diferente", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(100));
    const to = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const clock = new SystemClock();
    const store = new InMemoryIdempotencyStore();
    const svc = new TransferService(bus, clock, store);
    const tid1 = "t-1";
    const tid2 = "t-2";

    // ACT
    svc.transfer(from, to, USD(30), tid1);
    svc.transfer(from, to, USD(30), tid2);

    // ASSERT
    assert.lengthOf(bus.events, 2);
    assert.isTrue(from.balance.equals(USD(40)));
    assert.isTrue(to.balance.equals(USD(80)));
  });

  it("no marcar como procesado el transferId si falla por fondos insuficientes", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(10));
    const to = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const clock = new SystemClock();
    const store = new InMemoryIdempotencyStore();
    const svc = new TransferService(bus, clock, store);
    const tid = "t-err";

    // ACT + ASSERT
    assert.throw(() => svc.transfer(from, to, USD(30), tid), /insufficient/i);
    assert.lengthOf(bus.events, 0);
    assert.isTrue(from.balance.equals(USD(10)));
    assert.isTrue(to.balance.equals(USD(20)));
    assert.isFalse(store.hasBeenProcessed(tid));

    // ACT + ASSERT
    assert.throw(() => svc.transfer(from, to, USD(30), tid), /insufficient/i);
    assert.lengthOf(bus.events, 0);
    assert.isTrue(from.balance.equals(USD(10)));
    assert.isTrue(to.balance.equals(USD(20)));
    assert.isFalse(store.hasBeenProcessed(tid));
  });

  it("no marcar como procesado el transferId si falla por fondos insuficientes luego de aplicarse una primera transferencia", () => {
    // ARRANGE
    const from = new Account("A", "Alice", USD(25));
    const to = new Account("B", "Bob", USD(30));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const clock = new SystemClock();
    const store = new InMemoryIdempotencyStore();
    const svc = new TransferService(bus, clock, store);
    const tid1 = "t-1";
    const tid2 = "t-2";

    // ACT
    svc.transfer(from, to, USD(20), tid1);

    //  ASSERT
    assert.lengthOf(bus.events, 1);
    assert.isTrue(from.balance.equals(USD(5)));
    assert.isTrue(to.balance.equals(USD(50)));
    assert.isTrue(store.hasBeenProcessed(tid1));

    // ACT + ASSERT
    assert.throw(() => svc.transfer(from, to, USD(20), tid2), /insufficient/i);
    assert.lengthOf(bus.events, 1);
    assert.isTrue(from.balance.equals(USD(5)));
    assert.isTrue(to.balance.equals(USD(50)));
    assert.isFalse(store.hasBeenProcessed(tid2));
  });
});
