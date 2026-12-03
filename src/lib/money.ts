// Alle Beträge sind ganze Cent (Integer). Nie mit Kommazahlen rechnen.

/** "12,50" / "12.5" / "12" → 1250. Ungültig → null. */
export function parseEuro(input: string): number | null {
  const s = input.trim().replace(/\s|€/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const [euros, cents = ''] = s.split('.')
  return Number(euros) * 100 + Number(cents.padEnd(2, '0'))
}

/** 1250 → "12,50 €" */
export function formatEuro(cents: number): string {
  const sign = cents < 0 ? '−' : ''
  const abs = Math.abs(cents)
  const euros = Math.floor(abs / 100).toLocaleString('de-AT')
  return `${sign}${euros},${String(abs % 100).padStart(2, '0')} €`
}

/** 1250 → "12.50" (für Eingabefelder und EPC) */
export function centsToPlain(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`
}

/** Vorgeschlagene Vorauszahlung: Schätzung auf volle Euro aufgerundet. */
export function suggestedPrepay(estimateCents: number): number {
  return Math.ceil(estimateCents / 100) * 100
}

/** Differenz nach dem Einkauf. Nur bestätigte Vorauszahlungen zählen.
 *  > 0: Besteller zahlt nach · < 0: Shopper zahlt zurück */
export function difference(finalCents: number, prepaidCents: number, prepaidStatus: 'none' | 'sent' | 'confirmed'): number {
  return finalCents - (prepaidStatus === 'confirmed' ? prepaidCents : 0)
}

/** Hinweis, wenn Bon-Summe und Summe der Einzelbeträge stark abweichen (Shopper kauft evtl. selbst mit). */
export function receiptMismatch(receiptCents: number, sumFinalCents: number): boolean {
  if (sumFinalCents > receiptCents) return true // mehr verrechnet als bezahlt: immer melden
  return receiptCents - sumFinalCents > Math.max(2000, receiptCents * 0.5)
}
