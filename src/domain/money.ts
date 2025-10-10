export class Money {
  private readonly _minor: number;
  public readonly currency: string;
  private readonly _scale: number;

  constructor(minor: number, currency: string, scale: number = 2) {
    this._minor = minor;
    this.currency = currency;
    this._scale = scale;
  }

  static of(amount: number, currency: string, scale = 2): Money {
    const minor = Money.toMinorUnits(amount, scale);
    return new Money(minor, currency, scale);
  }

  get amount(): number {
    return this._minor / 10 ** this._scale;
  }

  add(_other: Money): Money {
    throw new Error("Not implemented");
  }

  subtract(_other: Money): Money {
    throw new Error("Not implemented");
  }

  multiply(_factor: number): Money {
    throw new Error("Not implemented");
  }

  equals(_other: Money): boolean {
    throw new Error("Not implemented");
  }

  compareTo(_other: Money): number {
    throw new Error("Not implemented");
  }

  format(): string {
    throw new Error("Not implemented");
  }

  private static toMinorUnits(amount: number, scale: number): number {
    const normalized = Money.roundHalfUp(amount, scale);
    const p = 10 ** scale;
    return Math.round((normalized + Number.EPSILON) * p);
  }

  private static roundHalfUp(value: number, decimals: number): number {
    const p = 10 ** decimals;
    return (Math.sign(value) * Math.round(Math.abs(value) * p)) / p;
  }
}
