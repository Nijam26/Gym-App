export const PAISA_PER_TAKA = 100;

/**
 * Formats integer paisa for display. Whole amounts omit decimals; partial
 * amounts always show two decimal places (for example ৳0.50).
 */
export function formatMoney(amountPaisa: number, symbol = '৳'): string {
  const rounded = Math.round(Number.isFinite(amountPaisa) ? amountPaisa : 0);
  const sign = rounded < 0 ? '-' : '';
  const absolute = Math.abs(rounded);
  const taka = Math.floor(absolute / PAISA_PER_TAKA);
  const paisa = absolute % PAISA_PER_TAKA;
  const takaText = taka.toLocaleString('en-US');
  return paisa === 0
    ? `${sign}${symbol}${takaText}`
    : `${sign}${symbol}${takaText}.${String(paisa).padStart(2, '0')}`;
}

/**
 * Parses a taka input (string or number) into integer paisa. Returns null for
 * invalid input. Accepts commas, a leading ৳ and at most two decimal places.
 */
export function parseTakaToPaisa(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const raw = String(input).trim().replace(/[৳,\s]/g, '');
  if (raw === '') return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * PAISA_PER_TAKA);
}

export function paisaToTakaInput(paisa: number): string {
  if (!Number.isFinite(paisa)) return '0';
  const taka = paisa / PAISA_PER_TAKA;
  return Number.isInteger(taka) ? String(taka) : taka.toFixed(2);
}

export function sumPaisa(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
