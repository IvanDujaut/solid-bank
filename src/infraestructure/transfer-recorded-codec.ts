import { EventCodec } from "./event-codec";
import { TransferRecorded } from "../domain/events";
import { Money } from "../domain/money";

type TransferRecordedDTO = {
  fromId: string;
  toId: string;
  amount: { amount: number; currency: string };
  timestamp: number;
};

export const TransferRecordedCodec: EventCodec<TransferRecorded, TransferRecordedDTO> = {
  toDTO(event) {
    return {
      fromId: event.fromId,
      toId: event.toId,
      amount: {
        amount: event.amount.amount,
        currency: event.amount.currency,
      },
      timestamp: event.timestamp,
    };
  },

  fromDTO(dto) {
    return {
      fromId: dto.fromId,
      toId: dto.toId,
      amount: Money.of(dto.amount.amount, dto.amount.currency),
      timestamp: dto.timestamp,
    };
  },
};
