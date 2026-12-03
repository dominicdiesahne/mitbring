// EPC-QR-Code (SEPA Credit Transfer, Version 002). Max. 331 Byte.
import { normalizeIban } from './iban'
import { centsToPlain } from './money'

export interface EpcInput {
  name: string
  iban: string
  amountCents: number
  text: string // Verwendungszweck
  bic?: string
}

export const EPC_MAX_BYTES = 331

const clip = (s: string, max: number) => s.replace(/[\r\n]+/g, ' ').trim().slice(0, max)

export function buildEpc({ name, iban, amountCents, text, bic = '' }: EpcInput): string {
  if (amountCents < 1 || amountCents > 99_999_999_999) throw new Error('Betrag ungültig')
  const lines = [
    'BCD',
    '002',
    '1', // UTF-8
    'SCT',
    clip(bic, 11),
    clip(name, 70),
    normalizeIban(iban),
    'EUR' + centsToPlain(amountCents),
    '', // Zweck (purpose code)
    '', // strukturierte Referenz
    clip(text, 140),
  ]
  // Umlaute zählen doppelt: Verwendungszweck kürzen, bis alles in 331 Byte passt
  const bytes = (s: string) => new TextEncoder().encode(s).length
  while (bytes(lines.join('\n')) > EPC_MAX_BYTES && lines[10].length > 0) lines[10] = lines[10].slice(0, -1)
  return lines.join('\n')
}

/** Verwendungszweck wie "Mitbring Billa 03.12. Max" */
export function paymentReference(store: string, shopAt: string, payer: string): string {
  const d = new Date(shopAt)
  const date = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`
  const firstWord = store.split(/\s+/)[0] ?? store
  return clip(`Mitbring ${firstWord} ${date} ${payer}`, 140)
}
