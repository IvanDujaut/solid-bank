import { assert, expect } from "chai";
import { Money } from "../domain/money";
import { TransferRecorded } from "../domain/events";
import { TransferRecordedCodec } from "../infraestructure/transfer-recorded-codec";

describe("EventCodec", () => {
  const USD = (n: number) => Money.of(n, "USD");

  it("convierte de evento de dominio a DTO plano y viceversa preservando semántica", () => {
    // ARRANGE
    const domainEvent: TransferRecorded = {
      fromId: "A",
      toId: "B",
      amount: USD(100),
      timestamp: 123456789,
    };

    // ACT
    const dto = TransferRecordedCodec.toDTO(domainEvent);
    const reconstructed = TransferRecordedCodec.fromDTO(dto);

    // ASSERT 1 — estructura DTO serializable
    assert.deepEqual(dto, {
      fromId: "A",
      toId: "B",
      amount: { amount: 100, currency: "USD" },
      timestamp: 123456789,
    });

    // ASSERT 2 — reconstrucción preserva igualdad semántica
    assert.equal(reconstructed.fromId, "A")
    assert.equal(reconstructed.toId, "B");
    assert.equal(reconstructed.timestamp, 123456789);
    assert.isTrue(reconstructed.amount.equals(USD(100)));
  });
});
