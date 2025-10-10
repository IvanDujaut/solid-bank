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
    if (!currency || typeof currency !== "string") throw new Error("Invalid currency");
    if (typeof amount !== "number" || Number.isNaN(amount)) throw new Error("Invalid amount");
    if (amount < 0) throw new Error("Amount must be non-negative");

    const minor = Money.toMinorUnits(amount, scale);
    return new Money(minor, currency, scale);
  }

  get amount(): number {
    return this._minor / 10 ** this._scale;
  }

  add(other: Money): Money {
    this.assertSameCurrencyAndScale(other);
    const minor = this._minor + other._minor;
    return new Money(minor, this.currency, this._scale);
  }

  subtract(other: Money): Money {
    this.assertSameCurrencyAndScale(other);
    const minor = this._minor - other._minor;
    if (minor < 0) throw new Error("Resulting amount would be negative");

    return new Money(minor, this.currency, this._scale);
  }

  multiply(factor: number): Money {
    if (typeof factor !== "number" || Number.isNaN(factor)) throw new Error("Invalid factor");
    if (factor < 0) throw new Error("Factor must be non-negative");

    const major = this.amount * factor;
    const normalized = Money.roundHalfUp(major, this._scale);
    const minor = Money.toMinorUnits(normalized, this._scale);
    return new Money(minor, this.currency, this._scale);
  }

  equals(other: Money): boolean {
    return (
      other instanceof Money &&
      this._minor === other._minor &&
      this.currency === other.currency &&
      this._scale === other._scale
    );
  }

  compareTo(other: Money): number {
    this.assertSameCurrencyAndScale(other);
    return this._minor === other._minor ? 0 : this._minor > other._minor ? 1 : -1;
  }

  format(): string {
    return this.amount.toFixed(this._scale);
  }

  private assertSameCurrencyAndScale(other: Money): void {
    if (this.currency !== other.currency || this._scale !== other._scale)
      throw new Error("Different currency or scale");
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
