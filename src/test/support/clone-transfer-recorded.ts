import { TransferRecorded } from "../../domain/events";
import { Money } from "../../domain/money";

export const cloneTransferRecorded = (e: TransferRecorded): TransferRecorded => ({
  fromId: e.fromId,
  toId: e.toId,
  timestamp: e.timestamp,
  amount: Money.of(e.amount.amount, e.amount.currency),
});