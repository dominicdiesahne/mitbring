import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, type Order, type Run } from '../api'
import { useMe, useOrders, useRun, useRunLive, useRunMutation, useShopperPayout } from '../api/hooks'
import { paymentReference } from '../lib/epc'
import { centsToPlain, difference, formatEuro, parseEuro, receiptMismatch } from '../lib/money'
import { Button, Card, ErrorBox, Field, Input, Page, Spinner, StatusBadge } from '../components/ui'
import { PaymentBox } from '../components/PaymentBox'
import { hasItems } from './Run'

function Receipt({ path }: { path: string }) {
  const url = useQuery({ queryKey: ['receipt', path], queryFn: () => api.receiptUrl(path), staleTime: 30 * 60_000 })
  if (!url.data) return null
  return <a href={url.data} target="_blank" rel="noreferrer"><img src={url.data} alt="Kassabon" className="max-h-80 w-full rounded-xl border border-stone-200 object-contain" /></a>
}

/** Nach jeder Änderung prüfen, ob die Runde dadurch abgeschlossen wurde → Push "Alles erledigt" */
async function notifyIfDone(runId: string) {
  const r = await api.getRun(runId)
  if (r.status === 'done') await api.notify(runId, 'done')
}

function ShopperView({ run, orders }: { run: Run; orders: Order[] }) {
  const id = run.id
  const editable = run.status === 'settling'
  const relevant = orders.filter(hasItems)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [total, setTotal] = useState('')
  useEffect(() => {
    setAmounts((prev) => {
      const next = { ...prev }
      for (const o of relevant) if (next[o.id] === undefined) next[o.id] = o.final_cents != null ? centsToPlain(o.final_cents).replace('.', ',') : ''
      return next
    })
  }, [orders]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (run.receipt_total_cents != null) setTotal(centsToPlain(run.receipt_total_cents).replace('.', ',')) }, [run.receipt_total_cents])

  const upload = useRunMutation(id, async (file: File) => {
    const path = await api.uploadReceipt(id, file)
    await api.updateRun(id, { receipt_path: path })
  })
  const saveTotal = useRunMutation(id, (cents: number) => api.updateRun(id, { receipt_total_cents: cents }))
  const saveAll = useRunMutation(id, async () => {
    for (const o of relevant) {
      const c = parseEuro(amounts[o.id] ?? '')
      if (c === null) throw new Error(`Betrag für ${o.user_name} fehlt oder ist ungültig`)
      if (c !== o.final_cents) await api.updateOrder(o.id, { final_cents: c })
    }
    await api.notify(id, 'settling')
  })
  const setReceived = useRunMutation(id, async ({ o, v }: { o: Order; v: boolean }) => { await api.updateOrder(o.id, { received: v }); await notifyIfDone(id) })
  const confirmPrepaid = useRunMutation(id, ({ o, ok }: { o: Order; ok: boolean }) => api.updateOrder(o.id, { prepaid_status: ok ? 'confirmed' : 'none' }))

  const totalCents = parseEuro(total || '')
  const sumFinal = relevant.reduce((s, o) => s + (o.final_cents ?? 0), 0)
  const allSet = relevant.every((o) => o.final_cents != null)
  const changed = relevant.some((o) => parseEuro(amounts[o.id] ?? '') !== o.final_cents)

  return (
    <>
      <Card className="space-y-3">
        <h2 className="font-semibold">Kassabon</h2>
        {run.receipt_path && <Receipt path={run.receipt_path} />}
        {editable && (
          <label className="block">
            <span className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-white px-4 font-medium">
              {upload.isPending ? 'Lädt hoch …' : run.receipt_path ? 'Neues Foto' : 'Bon fotografieren'}
            </span>
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
          </label>
        )}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (totalCents !== null) saveTotal.mutate(totalCents) }}>
          <div className="flex-1"><Field label="Summe laut Bon"><Input inputMode="decimal" placeholder="z. B. 48,30" disabled={!editable} value={total} onChange={(e) => setTotal(e.target.value)} /></Field></div>
          {editable && <Button variant="secondary" busy={saveTotal.isPending} disabled={totalCents === null || totalCents === run.receipt_total_cents}>Speichern</Button>}
        </form>
        {run.receipt_total_cents != null && allSet && receiptMismatch(run.receipt_total_cents, sumFinal) && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Hinweis: Einzelbeträge ({formatEuro(sumFinal)}) und Bon ({formatEuro(run.receipt_total_cents)}) weichen stark ab. Bitte nachrechnen.</p>
        )}
        <ErrorBox error={upload.error ?? saveTotal.error} />
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Betrag pro Person</h2>
        {relevant.map((o) => {
          const diff = o.final_cents != null ? difference(o.final_cents, o.prepaid_cents, o.prepaid_status) : null
          return (
            <div key={o.id} className="space-y-2 border-t border-stone-100 pt-3 first:border-0 first:pt-0">
              <div className="flex items-center justify-between">
                <p className="font-medium">{o.user_name}</p>
                <p className="text-xs text-stone-500">{o.items.filter((i) => i.status === 'bought' || i.status === 'substituted').length}/{o.items.length} Artikel gekauft</p>
              </div>
              <p className="text-xs text-stone-500">{o.items.map((i) => `${i.quantity}× ${i.text}${i.status === 'unavailable' ? ' (nicht da)' : ''}`).join(', ')}</p>
              <Input inputMode="decimal" placeholder="Betrag, z. B. 12,40" disabled={!editable} value={amounts[o.id] ?? ''} onChange={(e) => setAmounts({ ...amounts, [o.id]: e.target.value })} />
              <div className="text-sm text-stone-700">
                {o.prepaid_status === 'confirmed' && <p>Vorab erhalten: {formatEuro(o.prepaid_cents)}</p>}
                {o.prepaid_status === 'sent' && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-2 py-1">
                    <span>Vorab gemeldet: {formatEuro(o.prepaid_cents)}</span>
                    {editable && <span className="flex gap-1">
                      <button className="text-xs underline" onClick={() => confirmPrepaid.mutate({ o, ok: false })}>nicht da</button>
                      <button className="text-xs font-semibold underline" onClick={() => confirmPrepaid.mutate({ o, ok: true })}>erhalten</button>
                    </span>}
                  </div>
                )}
                {diff !== null && (diff > 0 ? <p>Zahlt noch <strong>{formatEuro(diff)}</strong></p> : diff < 0 ? <p>Du zahlst <strong>{formatEuro(-diff)}</strong> zurück</p> : <p>Passt genau</p>)}
                <p className="text-xs text-stone-500">{o.settled ? '✓ Hat bestätigt: Ware erhalten, Differenz beglichen' : 'Noch nicht bestätigt'}</p>
              </div>
              {editable && o.final_cents != null && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={o.received} onChange={(e) => setReceived.mutate({ o, v: e.target.checked })} />
                  Geld erhalten / ausgeglichen
                </label>
              )}
            </div>
          )
        })}
        {editable && <Button className="w-full" busy={saveAll.isPending} disabled={!changed && allSet} onClick={() => saveAll.mutate()}>{allSet && !changed ? 'Beträge verschickt ✓' : 'Beträge speichern & verschicken'}</Button>}
        <ErrorBox error={saveAll.error ?? setReceived.error ?? confirmPrepaid.error} />
      </Card>
      {run.status === 'done' && <p className="text-center text-brand-800">✓ Alles erledigt. Danke fürs Mitbringen!</p>}
    </>
  )
}

function OrdererView({ run, order }: { run: Run; order: Order }) {
  const id = run.id
  const me = useMe()
  const payout = useShopperPayout(id, run.status === 'settling')
  const settle = useRunMutation(id, async (v: boolean) => { await api.updateOrder(order.id, { settled: v }); await notifyIfDone(id) })
  const diff = order.final_cents != null ? difference(order.final_cents, order.prepaid_cents, order.prepaid_status) : null
  const ref = paymentReference(run.store, run.shop_at, me.data?.display_name ?? '') + ' Rest'

  return (
    <>
      <Card className="space-y-2">
        <h2 className="font-semibold">Deine Abrechnung</h2>
        <ul className="text-sm">
          {order.items.map((i) => <li key={i.id} className={i.status === 'unavailable' ? 'text-stone-400 line-through' : ''}>{i.quantity}× {i.text}{i.status === 'substituted' ? ' (ersetzt)' : ''}</li>)}
        </ul>
        {order.final_cents == null ? <p className="text-sm text-stone-600">{run.shopper_name} trägt deinen Betrag gleich ein.</p> : (
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt>Dein Einkauf</dt><dd className="font-semibold">{formatEuro(order.final_cents)}</dd></div>
            {order.prepaid_status !== 'none' && <div className="flex justify-between"><dt>Vorab {order.prepaid_status === 'confirmed' ? 'bezahlt' : 'gemeldet (noch nicht bestätigt)'}</dt><dd>−{formatEuro(order.prepaid_status === 'confirmed' ? order.prepaid_cents : 0)}</dd></div>}
            <div className="flex justify-between border-t border-stone-200 pt-1 text-base">
              <dt>{diff! > 0 ? 'Noch zu zahlen' : diff! < 0 ? 'Du bekommst zurück' : 'Differenz'}</dt>
              <dd className="font-bold">{formatEuro(Math.abs(diff!))}</dd>
            </div>
          </dl>
        )}
      </Card>

      {diff !== null && diff > 0 && run.status === 'settling' && !order.settled && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Nachzahlen</h2>
          {payout.data ? <PaymentBox payout={payout.data} amountCents={diff} reference={ref} /> : <p className="text-sm text-stone-600">Keine IBAN hinterlegt – bitte bar an {run.shopper_name}.</p>}
        </Card>
      )}
      {diff !== null && diff < 0 && <p className="text-sm text-stone-600">{run.shopper_name} überweist dir {formatEuro(-diff)} zurück oder gibt es dir bar.</p>}

      {run.receipt_path && <Card className="space-y-2"><h2 className="font-semibold">Kassabon</h2><Receipt path={run.receipt_path} /></Card>}

      {run.status === 'settling' && order.final_cents != null && (
        <Card className="space-y-2">
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-6 w-6 accent-brand-700" checked={order.settled} onChange={(e) => settle.mutate(e.target.checked)} />
            <span>Ware erhalten{diff! > 0 ? ' und Differenz bezahlt' : ''}</span>
          </label>
          <p className="text-xs text-stone-500">{order.received ? `✓ ${run.shopper_name} hat bestätigt.` : `${run.shopper_name} bestätigt noch den Ausgleich.`}</p>
          <ErrorBox error={settle.error} />
        </Card>
      )}
      {run.status === 'done' && <p className="text-center text-brand-800">✓ Alles erledigt.</p>}
    </>
  )
}

export function Settle() {
  const { id = '' } = useParams()
  useRunLive(id)
  const run = useRun(id)
  const orders = useOrders(id)
  const me = useMe()
  if (run.isLoading || orders.isLoading || me.isLoading) return <Page title="Abrechnung" back={`/run/${id}`}><Spinner /></Page>
  const r = run.data
  if (!r) return <Page title="Abrechnung" back={`/run/${id}`}><ErrorBox error={run.error ?? 'Nicht gefunden'} /></Page>
  const mine = orders.data?.find((o) => o.user_id === me.data?.id)
  return (
    <Page title={`Abrechnung ${r.store}`} back={`/run/${id}`} action={<StatusBadge status={r.status} />}>
      {r.status !== 'settling' && r.status !== 'done' && <p className="text-sm text-stone-600">Die Abrechnung startet, sobald der Einkauf fertig ist.</p>}
      {r.shopper_id === me.data?.id
        ? <ShopperView run={r} orders={orders.data ?? []} />
        : mine && hasItems(mine) ? <OrdererView run={r} order={mine} /> : <p>Du hast in dieser Runde nichts bestellt.</p>}
    </Page>
  )
}
