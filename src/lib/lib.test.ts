import { describe, expect, it } from 'vitest'
import { isValidIban, normalizeIban, formatIban } from './iban'
import { buildEpc, EPC_MAX_BYTES, paymentReference } from './epc'
import { difference, formatEuro, parseEuro, receiptMismatch, suggestedPrepay } from './money'
import { suggestCategory } from './categories'

describe('IBAN', () => {
  it('akzeptiert gültige AT- und DE-IBANs', () => {
    expect(isValidIban('AT61 1904 3002 3457 3201')).toBe(true)
    expect(isValidIban('at611904300234573201')).toBe(true)
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true)
  })
  it('lehnt falsche Prüfziffer, Länge und Land ab', () => {
    expect(isValidIban('AT611904300234573202')).toBe(false)
    expect(isValidIban('AT61190430023457320')).toBe(false)
    expect(isValidIban('DE8937040044053201300')).toBe(false)
    expect(isValidIban('XX611904300234573201')).toBe(false)
    expect(isValidIban('')).toBe(false)
  })
  it('normalisiert und formatiert', () => {
    expect(normalizeIban(' at61 1904 ')).toBe('AT611904')
    expect(formatIban('AT611904300234573201')).toBe('AT61 1904 3002 3457 3201')
  })
})

describe('EPC', () => {
  it('baut den Text wie im Bauplan', () => {
    const s = buildEpc({ name: 'Anna Muster', iban: 'AT61 1904 3002 3457 3201', amountCents: 1250, text: 'Mitbring Billa 03.12. Max' })
    expect(s).toBe('BCD\n002\n1\nSCT\n\nAnna Muster\nAT611904300234573201\nEUR12.50\n\n\nMitbring Billa 03.12. Max')
  })
  it('kürzt Name und Zweck und bleibt unter 331 Byte', () => {
    const s = buildEpc({ name: 'Ä'.repeat(100), iban: 'AT611904300234573201', amountCents: 5, text: 'ü'.repeat(200) })
    const lines = s.split('\n')
    expect(lines[5].length).toBe(70)
    expect(lines[10].length).toBeLessThanOrEqual(140)
    expect(lines[10].length).toBeGreaterThan(50)
    expect(lines[7]).toBe('EUR0.05')
    expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(EPC_MAX_BYTES)
  })
  it('lehnt 0 € ab', () => {
    expect(() => buildEpc({ name: 'A', iban: 'AT611904300234573201', amountCents: 0, text: '' })).toThrow()
  })
  it('Verwendungszweck', () => {
    expect(paymentReference('Billa Hauptstraße', '2026-12-03T16:00:00', 'Max')).toBe('Mitbring Billa 03.12. Max')
  })
})

describe('Geld', () => {
  it('parst Euro-Eingaben in Cent', () => {
    expect(parseEuro('12,50')).toBe(1250)
    expect(parseEuro('12.5')).toBe(1250)
    expect(parseEuro('7')).toBe(700)
    expect(parseEuro('0,07')).toBe(7)
    expect(parseEuro('12,505')).toBeNull()
    expect(parseEuro('abc')).toBeNull()
    expect(parseEuro('-3')).toBeNull()
  })
  it('formatiert', () => {
    expect(formatEuro(1240)).toBe('12,40 €')
    expect(formatEuro(-5)).toBe('−0,05 €')
    expect(formatEuro(123456)).toMatch(/^1.234,56 €$/)
  })
  it('Vorauszahlung rundet auf volle Euro auf', () => {
    expect(suggestedPrepay(1201)).toBe(1300)
    expect(suggestedPrepay(1200)).toBe(1200)
    expect(suggestedPrepay(0)).toBe(0)
  })
  it('Differenz zählt nur bestätigte Vorauszahlung', () => {
    expect(difference(1240, 1500, 'confirmed')).toBe(-260)
    expect(difference(1240, 1500, 'sent')).toBe(1240)
    expect(difference(1240, 1000, 'confirmed')).toBe(240)
  })
  it('Bon-Abweichung', () => {
    expect(receiptMismatch(5000, 4800)).toBe(false)
    expect(receiptMismatch(5000, 5100)).toBe(true)
    expect(receiptMismatch(10000, 2000)).toBe(true)
  })
})

describe('Kategorien', () => {
  it('schlägt passende Kategorien vor', () => {
    expect(suggestCategory('Milch 3,5%')).toBe('Kühlregal')
    expect(suggestCategory('Bananen')).toBe('Obst & Gemüse')
    expect(suggestCategory('10 Eier')).toBe('Kühlregal')
    expect(suggestCategory('Eis Vanille')).toBe('Tiefkühl')
    expect(suggestCategory('Klopapier')).toBe('Drogerie')
    expect(suggestCategory('Fahrradschlauch')).toBe('Sonstiges')
  })
})
