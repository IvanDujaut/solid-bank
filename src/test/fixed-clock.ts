import { Clock } from "./clock";

export class FixedClock implements Clock {
  constructor(private readonly fixedNow: number) { }
  now(): number {
    return this.fixedNow;
  }
}
