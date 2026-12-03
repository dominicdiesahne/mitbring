// IBAN-Prüfung nach ISO 13616 (Länge pro Land + Modulo 97)

const LENGTHS: Record<string, number> = {
  AT: 20, DE: 22, CH: 21, LI: 21, IT: 27, SI: 19, HU: 28, CZ: 24, SK: 24, HR: 21,
  NL: 18, BE: 16, LU: 20, FR: 27, ES: 24, PT: 25, IE: 22, PL: 28, RO: 24, BG: 22,
  GR: 27, DK: 18, SE: 24, FI: 18, NO: 15, EE: 20, LV: 21, LT: 20, MT: 31, CY: 28, GB: 22,
}

export const IBAN_ERROR = 'IBAN stimmt nicht – bitte prüfen'

export function normalizeIban(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase()
}

export function isValidIban(input: string): boolean {
  const iban = normalizeIban(input)
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  const len = LENGTHS[iban.slice(0, 2)]
  if (len === undefined || iban.length !== len) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  // Buchstaben → Zahlen (A=10 … Z=35), Modulo stückweise, damit keine Riesenzahl entsteht
  let remainder = 0
  for (const ch of rearranged) {
    const v = ch >= 'A' ? ch.charCodeAt(0) - 55 : Number(ch)
    remainder = Number(String(remainder) + String(v)) % 97
  }
  return remainder === 1
}

export function formatIban(input: string): string {
  return normalizeIban(input).replace(/(.{4})/g, '$1 ').trim()
}
