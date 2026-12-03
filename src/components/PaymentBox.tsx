import { QRCodeSVG } from 'qrcode.react'
import { buildEpc } from '../lib/epc'
import { formatIban } from '../lib/iban'
import { centsToPlain, formatEuro } from '../lib/money'
import type { Payout } from '../api'
import { CopyButton } from './ui'

/** IBAN, Betrag und Zweck mit Kopier-Buttons; QR-Code für Laptop oder fremdes Handy. */
export function PaymentBox({ payout, amountCents, reference }: { payout: Payout; amountCents: number; reference: string }) {
  let epc: string | null = null
  try { epc = buildEpc({ name: payout.account_holder, iban: payout.iban, amountCents, text: reference }) } catch { epc = null }
  return (
    <div className="space-y-3">
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-2"><dt className="text-stone-500">An</dt><dd className="font-medium">{payout.account_holder}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-stone-500">IBAN</dt><dd className="font-mono text-xs leading-5">{formatIban(payout.iban)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-stone-500">Betrag</dt><dd className="font-semibold">{formatEuro(amountCents)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-stone-500">Zweck</dt><dd className="text-right">{reference}</dd></div>
      </dl>
      <div className="grid grid-cols-1 gap-2">
        <CopyButton value={payout.iban} label="IBAN kopieren" />
        <CopyButton value={centsToPlain(amountCents).replace('.', ',')} label="Betrag kopieren" />
        <CopyButton value={reference} label="Verwendungszweck kopieren" />
      </div>
      {epc && (
        <details className="rounded-xl bg-stone-50 p-3">
          <summary className="cursor-pointer text-sm font-medium text-stone-700">QR-Code zum Scannen (z. B. George → „Zahlen mit Code“)</summary>
          <div className="mt-3 flex justify-center rounded-lg bg-white p-3">
            <QRCodeSVG value={epc} size={208} level="M" marginSize={2} />
          </div>
          <p className="mt-2 text-xs text-stone-500">Den Code mit einem anderen Gerät scannen. Am selben Handy die Kopier-Buttons nutzen.</p>
        </details>
      )}
      <p className="text-xs text-stone-500">Mitbring hält nie Geld. Die Überweisung geht direkt von Bank zu Bank.</p>
    </div>
  )
}
