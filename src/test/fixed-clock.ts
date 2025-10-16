import { Clock } from "../domain/clock";

export class FixedClock implements Clock {
  constructor(private readonly fixedNow: number) { }
  now(): number {
    return this.fixedNow;
  }
}
