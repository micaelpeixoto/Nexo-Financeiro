declare const centsBrand: unique symbol;
declare const positiveBrand: unique symbol;

export type Cents = number & {readonly [centsBrand]: true};
export type PositiveCents = Cents & {readonly [positiveBrand]: true};

export const MAX_CENTS = 99_999_999_999;
export const MAX_INSTALLMENTS = 120;

export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_CENTS) {
    throw new RangeError('Valor deve ser um número inteiro de centavos dentro do limite monetário.');
  }
  return (value === 0 ? 0 : value) as Cents;
}

export function positiveCents(value: number): PositiveCents {
  const amount = cents(value);
  if (amount <= 0) throw new RangeError('O lançamento deve ter pelo menos um centavo.');
  return amount as PositiveCents;
}

export function addCents(left: number, right: number): Cents {
  return cents(cents(left) + cents(right));
}

export function subtractCents(left: number, right: number): Cents {
  return cents(cents(left) - cents(right));
}

export function compareCents(left: number, right: number): -1 | 0 | 1 {
  const a = cents(left);
  const b = cents(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

export function parseBRLCents(text: string): Cents {
  const match = typeof text === 'string' ? /^(-?)([0-9]+)(?:,([0-9]{1,2}))?$/.exec(text) : null;
  if (!match || match[0] !== text) {
    throw new TypeError('Use reais sem separador de milhares, com até duas casas após a vírgula.');
  }
  const [, sign, whole, fraction = ''] = match;
  return cents(Number(sign + whole + fraction.padEnd(2, '0')));
}

export function formatBRL(value: number): string {
  const amount = cents(value);
  const digits = String(Math.abs(amount)).padStart(3, '0');
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${amount < 0 ? '-' : ''}R$ ${whole},${digits.slice(-2)}`;
}

export function validateInstallmentCount(total: PositiveCents, count: number): void {
  const amount = positiveCents(total);
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_INSTALLMENTS) {
    throw new RangeError('A quantidade de parcelas deve ser um inteiro de 1 a 120.');
  }
  if (amount < count) throw new RangeError('Cada parcela deve ter pelo menos um centavo.');
}

export function splitInstallments(value: number, count: number): PositiveCents[] {
  const total = positiveCents(value);
  validateInstallmentCount(total, count);
  const remainder = cents(total % count);
  const base = positiveCents(subtractCents(total, remainder) / count);
  return Array.from({length: count}, (_, index) =>
    index < remainder ? positiveCents(addCents(base, 1)) : base);
}
