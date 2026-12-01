declare const civilDateBrand: unique symbol;
export type CivilDate = string & {readonly [civilDateBrand]: true};

const FIRST_YEAR = 1;
const LAST_YEAR = 9999;
const MONTHS_PER_YEAR = 12;

function validateYear(year: number): void {
  if (!Number.isSafeInteger(year) || year < FIRST_YEAR || year > LAST_YEAR) {
    throw new RangeError('O ano civil deve estar entre 0001 e 9999.');
  }
}

export function isLeapYear(year: number): boolean {
  validateYear(year);
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  const leap = isLeapYear(year);
  if (!Number.isSafeInteger(month) || month < 1 || month > MONTHS_PER_YEAR) {
    throw new RangeError('O mês deve estar entre 1 e 12.');
  }
  if (month === 2) return leap ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function civilDate(value: string): CivilDate {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError('Data interna deve usar o formato AAAA-MM-DD.');
  }
  const [year, month, day] = value.split('-').map(Number);
  if (day < 1 || day > daysInMonth(year, month)) {
    throw new RangeError('O dia não existe no mês informado.');
  }
  return value as CivilDate;
}

export function parseBrazilianDate(value: string): CivilDate {
  if (typeof value !== 'string' || value.length !== 10 || !/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    throw new TypeError('Data deve usar o formato DD/MM/AAAA.');
  }
  const [day, month, year] = value.split('/');
  return civilDate(`${year}-${month}-${day}`);
}

export function formatBrazilianDate(value: string): string {
  const [year, month, day] = civilDate(value).split('-');
  return `${day}/${month}/${year}`;
}

export function compareCivilDates(left: string, right: string): -1 | 0 | 1 {
  const a = civilDate(left);
  const b = civilDate(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Calculate each occurrence from the original date, including after a shorter month. */
export function monthlyDueDate(original: string, monthOffset: number): CivilDate {
  const [year, month, day] = civilDate(original).split('-').map(Number);
  if (!Number.isSafeInteger(monthOffset)) throw new RangeError('O deslocamento em meses deve ser inteiro.');
  const target = (year - FIRST_YEAR) * MONTHS_PER_YEAR + month - 1 + monthOffset;
  if (!Number.isSafeInteger(target) || target < 0 || target >= LAST_YEAR * MONTHS_PER_YEAR) {
    throw new RangeError('O mês calculado está fora da faixa de datas civis.');
  }
  const targetYear = Math.floor(target / MONTHS_PER_YEAR) + FIRST_YEAR;
  const targetMonth = target % MONTHS_PER_YEAR + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return civilDate(`${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`);
}
