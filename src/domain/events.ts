import { Money } from "./money";

export interface TransferRecorded {
  fromId: string;
  toId: string;
  amount: Money;
  timestamp: number;
};
