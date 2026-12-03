import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, type Item, type SubstituteRule } from '../api'
import { useMe, useRun, useRunLive, useRunMutation, useShopperPayout } from '../api/hooks'
import { CATEGORIES, suggestCategory } from '../lib/categories'
import { paymentReference } from '../lib/epc'
import { formatEuro, parseEuro, suggestedPrepay, centsToPlain } from '../lib/money'
import { Button, Card, Countdown, ErrorBox, Field, Input, Page, Select, Spinner } from '../components/ui'
import { PaymentBox } from '../components/PaymentBox'
import { SUB_LABEL } from './Run'

export function Order() {
  const { id = '' } = useParams()
  useRunLive(id)
  const run = useRun(id)
  const me = useMe()
  const order = useQuery({ queryKey: ['orders', id, 'mine'], queryFn: () => api.ensureMyOrder(id), retry: false })
  const r = run.data
  const o = order.data
  const open = !!r && r.status === 'open' && new Date(r.order_deadline) > new Date()
  const wantsPrepay = !!r && r.payment_mode !== 'postpay'
  const payout = useShopperPayout(id, wantsPrepay)

  const refetchMine = () => order.refetch()
  const add = useRunMutation(id, async (item: Omit<Item, 'id' | 'order_id' | 'status' | 'created_at'>) => { await api.addItem(o!.id, item); await refetchMine() })
  const remove = useRunMutation(id, async (itemId: string) => { await api.deleteItem(itemId); await refetchMine() })
  const setEstimate = useRunMutation(id, async (cents: number) => { await api.updateOrder(o!.id, { estimate_cents: cents }); await refetchMine() })
  const prepay = useRunMutation(id, async (cents: number | null) => {
    if (cents === null) await api.updateOrder(o!.id, { prepaid_status: 'none' })
    else { await api.updateOrder(o!.id, { prepaid_cents: cents }); await api.updateOrder(o!.id, { prepaid_status: 'sent' }); await api.notify(id, 'prepaid_sent') }
    await refetchMine()
  })

  // Formular für neuen Artikel
  const [text, setText] = useState('')
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')
  const [sub, setSub] = useState<SubstituteRule>('similar')
  const [cat, setCat] = useState<string>('')
  const [catTouched, setCatTouched] = useState(false)
  useEffect(() => { if (!catTouched) setCat(text.trim() ? suggestCategory(text) : '') }, [text, catTouched])

  const [estimate, setEstimateText] = useState('')
  useEffect(() => { if (o) setEstimateText(o.estimate_cents ? centsToPlain(o.estimate_cents).replace('.', ',') : '') }, [o?.estimate_cents]) // eslint-disable-line react-hooks/exhaustive-deps
  const estimateCents = parseEuro(estimate || '0')

  if (run.isLoading || order.isLoading) return <Page title="Bestellen" back={`/run/${id}`}><Spinner /></Page>
  if (!r || !o) return <Page title="Bestellen" back={`/run/${id}`}><ErrorBox error={order.error ?? run.error ?? 'Nicht gefunden'} /></Page>

  const limitReached = !!r.max_items_per_person && o.items.length >= r.max_items_per_person
  const amount = suggestedPrepay(o.estimate_cents)
  const reference = paymentReference(r.store, r.shop_at, me.data?.display_name ?? '')

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    add.mutate({ text: text.trim(), quantity: qty, note: note.trim() || null, substitute: sub, category: cat || suggestCategory(text) }, {
      onSuccess: () => { setText(''); setQty(1); setNote(''); setSub('similar'); setCatTouched(false) },
    })
  }

  return (
    <Page title={`Bestellen bei ${r.store}`} back={`/run/${id}`}>
      {open
        ? <p className="text-sm text-stone-600">Bestellschluss in <strong><Countdown to={r.order_deadline} /></strong>. Bis dahin kannst du alles ändern.</p>
        : <p className="rounded-xl bg-stone-100 px-3 py-2 text-sm text-stone-700">Bestellschluss ist vorbei – Änderungen sind gesperrt.</p>}

      <Card className="space-y-2">
        <h2 className="font-semibold">Deine Artikel {r.max_items_per_person ? <span className="font-normal text-stone-500">({o.items.length}/{r.max_items_per_person})</span> : null}</h2>
        {o.items.length === 0 && <p className="text-sm text-stone-500">Noch leer.</p>}
        <ul className="divide-y divide-stone-100">
          {o.items.map((i) => (
            <li key={i.id} className="flex items-start justify-between gap-2 py-2">
              <div>
                <p className="font-medium">{i.quantity}× {i.text}</p>
                <p className="text-xs text-stone-500">{[i.category, SUB_LABEL[i.substitute], i.note].filter(Boolean).join(' · ')}</p>
              </div>
              {open && <button aria-label={`${i.text} entfernen`} className="rounded-lg px-2 py-1 text-stone-400 hover:bg-red-50 hover:text-red-700" onClick={() => remove.mutate(i.id)}>✕</button>}
            </li>
          ))}
        </ul>
        <ErrorBox error={remove.error} />
      </Card>

      {open && !limitReached && (
        <Card>
          <form className="space-y-3" onSubmit={submit}>
            <div className="flex gap-2">
              <div className="flex-1"><Field label="Artikel"><Input value={text} maxLength={120} placeholder="z. B. Hafermilch 1 l" onChange={(e) => setText(e.target.value)} /></Field></div>
              <div className="w-20"><Field label="Menge"><Input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))} /></Field></div>
            </div>
            <Field label="Notiz (optional)"><Input value={note} maxLength={200} placeholder="z. B. die günstigste, Bio" onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Wenn nicht da">
                <Select value={sub} onChange={(e) => setSub(e.target.value as SubstituteRule)}>
                  {(Object.keys(SUB_LABEL) as SubstituteRule[]).map((k) => <option key={k} value={k}>{SUB_LABEL[k]}</option>)}
                </Select>
              </Field>
              <Field label="Kategorie">
                <Select value={cat} onChange={(e) => { setCat(e.target.value); setCatTouched(true) }}>
                  <option value="">automatisch</option>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
            </div>
            <Button className="w-full" busy={add.isPending} disabled={!text.trim()}>Hinzufügen</Button>
            <ErrorBox error={add.error} />
          </form>
        </Card>
      )}
      {open && limitReached && <p className="text-sm text-stone-600">Limit von {r.max_items_per_person} Artikeln erreicht.</p>}

      {o.items.length > 0 && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Geschätzter Betrag</h2>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (estimateCents !== null) setEstimate.mutate(estimateCents) }}>
            <Input inputMode="decimal" placeholder="z. B. 12,50" disabled={!open || o.prepaid_status !== 'none'} value={estimate} onChange={(e) => setEstimateText(e.target.value)} className="flex-1" />
            {open && o.prepaid_status === 'none' && <Button variant="secondary" busy={setEstimate.isPending} disabled={estimateCents === null || estimateCents === o.estimate_cents}>Speichern</Button>}
          </form>
          {estimateCents === null && <p className="text-sm text-red-700">Betrag wie 12,50 eingeben</p>}
          <ErrorBox error={setEstimate.error} />
        </Card>
      )}

      {wantsPrepay && o.items.length > 0 && (
        <Card className="space-y-3">
          <h2 className="font-semibold">{r.payment_mode === 'prepay' ? 'Vorab bezahlen' : 'Vorab bezahlen (freiwillig)'}</h2>
          {o.prepaid_status === 'none' && (
            o.estimate_cents === 0 ? <p className="text-sm text-stone-600">Trag oben einen geschätzten Betrag ein, dann siehst du hier die Überweisungsdaten.</p>
            : payout.isLoading ? <Spinner />
            : !payout.data ? <p className="text-sm text-stone-600">{r.shopper_name} hat keine IBAN hinterlegt. Bitte nachher bar oder direkt ausmachen.</p>
            : <>
                <p className="text-sm text-stone-600">Vorschlag: {formatEuro(amount)} (Schätzung auf volle Euro aufgerundet). Der Rest wird nachher ausgeglichen.</p>
                <PaymentBox payout={payout.data} amountCents={amount} reference={reference} />
                {open && <Button className="w-full" busy={prepay.isPending} onClick={() => prepay.mutate(amount)}>Habe {formatEuro(amount)} überwiesen</Button>}
              </>
          )}
          {o.prepaid_status === 'sent' && <>
            <p className="text-sm">Du hast {formatEuro(o.prepaid_cents)} als überwiesen gemeldet. {r.shopper_name} bestätigt, sobald das Geld da ist.</p>
            <Button variant="ghost" className="w-full text-sm" busy={prepay.isPending} onClick={() => prepay.mutate(null)}>Doch nicht überwiesen</Button>
          </>}
          {o.prepaid_status === 'confirmed' && <p className="text-sm text-brand-800">✓ {r.shopper_name} hat {formatEuro(o.prepaid_cents)} erhalten.</p>}
          <ErrorBox error={prepay.error} />
        </Card>
      )}
    </Page>
  )
}
