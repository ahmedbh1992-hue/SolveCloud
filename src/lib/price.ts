export interface PriceSource {
  priceLabel?: string;
  priceUsd?: number;
}

const PURE_NUMBER_RE = /^\d+(?:\.\d+)?$/;
const FIRST_NUMBER_RE = /\d+(?:\.\d+)?/;

export function getRawPriceText(source: PriceSource | null | undefined): string {
  if (!source) return '';
  if (typeof source.priceLabel === 'string' && source.priceLabel.trim().length > 0) {
    return source.priceLabel.trim();
  }
  if (typeof source.priceUsd === 'number' && Number.isFinite(source.priceUsd) && source.priceUsd > 0) {
    return Number.isInteger(source.priceUsd)
      ? String(source.priceUsd)
      : source.priceUsd.toFixed(2).replace(/\.?0+$/, '');
  }
  return '';
}

export function isPureNumericPrice(rawText: string): boolean {
  return PURE_NUMBER_RE.test(rawText.trim());
}

/**
 * Extracts the first numeric value from a price string (e.g. "290 MAD" -> 290, "€19.5" -> 19.5).
 * Returns null if no number > 0 is found (e.g. "", "مجاني", "Free", "0").
 */
export function extractNumericPrice(rawInput?: string | number | null): number | null {
  if (typeof rawInput === 'number') {
    return Number.isFinite(rawInput) && rawInput > 0 ? rawInput : null;
  }
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const match = trimmed.match(FIRST_NUMBER_RE);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * True when the offer has a price string/number containing a number strictly greater than 0.
 */
export function hasPositiveNumericPrice(source: PriceSource | null | undefined): boolean {
  const raw = getRawPriceText(source);
  if (!raw) return false;
  return extractNumericPrice(raw) !== null;
}

/**
 * Formats the display label:
 * - Pure numbers (e.g. "29", "19.5") display with "$" prefix -> "$29", "$19.5".
 * - Text with currencies or words (e.g. "290 MAD", "€15", "مجاني") displays as-is.
 */
export function formatPriceDisplay(source: PriceSource | null | undefined): string {
  const raw = getRawPriceText(source);
  if (!raw) return '';
  if (isPureNumericPrice(raw)) {
    return `$${raw}`;
  }
  return raw;
}
