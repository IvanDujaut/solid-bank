import { expect } from "chai";
import { Money } from "../domain/money";
import { Account } from "../domain/account";
import { TransferService, InMemoryEventBus } from "../domain/transfer-service";
import { TransferRecorded } from "../domain/events";
import { FixedClock } from "./fixed-clock";

describe("TransferService", () => {
  const USD = (n: number) => Money.of(n, "USD");

  it("transfiere de A a B de forma atómica y registra evento", () => {
    const a = new Account("A", "Alice", USD(100));
    const b = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    svc.transfer(a, b, USD(30));

    expect(a.balance.equals(USD(70))).to.equal(true);
    expect(b.balance.equals(USD(50))).to.equal(true);
    expect(bus.events).to.have.length(1);
    const ev = bus.events[0] as TransferRecorded;
    expect(ev.fromId).to.equal("A");
    expect(ev.toId).to.equal("B");
    expect(ev.amount.equals(USD(30))).to.equal(true);
    expect(typeof ev.timestamp).to.equal("number");
  });

  it("si falla el retiro, no hay depósito ni evento", () => {
    const a = new Account("A", "Alice", USD(10));
    const b = new Account("B", "Bob", USD(20));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    expect(() => svc.transfer(a, b, USD(30))).to.throw(/insufficient/i);
    expect(a.balance.equals(USD(10))).to.equal(true);
    expect(b.balance.equals(USD(20))).to.equal(true);
    expect(bus.events).to.have.length(0);
  });

  it("requiere misma moneda en cuentas y monto", () => {
    const a = new Account("A", "Alice", USD(100));
    const b = new Account("B", "Bob", Money.of(0, "EUR"));
    const bus = new InMemoryEventBus<TransferRecorded>();
    const svc = new TransferService(bus);

    expect(() => svc.transfer(a, b, USD(10))).to.throw(/currency/i);
  });

  it("usa el Clock inyectado para setear el timestamp del evento", () => {
    const fixedNow = 1710000000000;
    const clock = new FixedClock(fixedNow);
    const bus = new InMemoryEventBus<TransferRecorded>();

    const svc = new TransferService(bus, clock);

    const a = new Account("A", "Alice", USD(100));
    const b = new Account("B", "Bob", USD(0));

    svc.transfer(a, b, USD(10));

    expect(bus.events).to.have.length(1);
    const ev = bus.events[0] as TransferRecorded;
    expect(ev.timestamp).to.equal(fixedNow);
    expect(ev.fromId).to.equal("A");
    expect(ev.toId).to.equal("B");
    expect(ev.amount.equals(USD(10))).to.equal(true);
  });
});
