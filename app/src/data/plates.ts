/**
 * Indian number plates: normalise, check the format, pretty-print, and find a
 * near match for a misread (plan 5.1 "Shayad …").
 *   Standard: TS 09 UC 5336 = 2 letters (state) + 1–2 digits (RTO) + 0–3 letters (series) + 4 digits
 *   BH series: 22 BH 1234 AB
 */

const STANDARD = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/;
const BH = /^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/;

/** Uppercase, spaces and hyphens removed: "ts 09-uc 5336" → "TS09UC5336". */
export function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, "");
}

export function isValidPlate(raw: string): boolean {
  const p = normalizePlate(raw);
  return STANDARD.test(p) || BH.test(p);
}

/** "TS09UC5336" → "TS 09 UC 5336". Unknown formats come back unchanged. */
export function formatPlate(raw: string): string {
  const p = normalizePlate(raw);
  const s = STANDARD.exec(p);
  if (s) return [s[1], s[2].padStart(2, "0"), s[3], s[4]].filter(Boolean).join(" ");
  const b = BH.exec(p);
  if (b) return `${b[1]} ${b[2]} ${b[3]} ${b[4]}`;
  return p;
}

/** Characters an OCR mixes up. */
const CONFUSABLE: Record<string, string[]> = {
  "0": ["O", "D", "Q"],
  O: ["0", "D", "Q"],
  D: ["0", "O"],
  Q: ["0", "O"],
  "1": ["I", "L", "7"],
  I: ["1", "L"],
  L: ["1", "I"],
  "7": ["1"],
  "8": ["B"],
  B: ["8"],
  "5": ["S"],
  S: ["5"],
  "2": ["Z"],
  Z: ["2"],
  "6": ["G"],
  G: ["6"],
};

/** Same length, exactly one position different, and that pair is a known OCR mix-up. */
export function isOneCharMisread(read: string, actual: string): boolean {
  const a = normalizePlate(read);
  const b = normalizePlate(actual);
  if (a.length !== b.length || a === b) return false;
  let diff = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      if (diff !== -1) return false;
      diff = i;
    }
  }
  return CONFUSABLE[a[diff]]?.includes(b[diff]) ?? false;
}

/** A misread version of a plate, for sample data: one confusable character swapped. */
export function misread(plate: string, pickIndex: (n: number) => number): string {
  const p = normalizePlate(plate);
  const positions = [...p].map((c, i) => (CONFUSABLE[c] ? i : -1)).filter((i) => i >= 0);
  if (positions.length === 0) return p;
  const i = positions[pickIndex(positions.length)];
  const options = CONFUSABLE[p[i]];
  return p.slice(0, i) + options[pickIndex(options.length)] + p.slice(i + 1);
}

/** The known plate a read is probably meant to be, if exactly one matches as a one-character misread. */
export function suggestPlate(read: string, known: Iterable<string>): string | undefined {
  const hits: string[] = [];
  for (const k of known) if (isOneCharMisread(read, k)) hits.push(k);
  return hits.length === 1 ? hits[0] : undefined;
}
