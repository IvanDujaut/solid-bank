import { Clock } from "../domain/clock";

export class FixedClock implements Clock {
  constructor(private readonly fixedNow: number) { }
  now(): number {
    return this.fixedNow;
  }
}

export class ManualClock implements Clock {
  constructor(private t: number) {}
  
  now(): number { 
    return this.t;
  }
  
  tick(ms = 1): void { 
    this.t += ms;
  }
}
