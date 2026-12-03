import { useParams } from 'react-router-dom'
import { api, type Order } from '../api'
import { useMe, useOrders, useRun, useRunLive, useRunMutation, useRunStats } from '../api/hooks'
import { formatEuro } from '../lib/money'
import { Button, Card, Countdown, ErrorBox, LinkButton, Page, Spinner, StatusBadge, fmtWhen } from '../components/ui'
import { PAYMENT_LABEL } from './NewRun'

export const SUB_LABEL = { similar: 'Ähnliches ok', skip: 'Sonst weglassen', ask: 'Bitte fragen' } as const
export const hasItems = (o: Order) => o.items.length > 0

export function Run() {
  const { id = '' } = useParams()
  useRunLive(id)
  const run = useRun(id)
  const orders = useOrders(id)
  const stats = useRunStats(id)
  const me = useMe()

  const setStatus = useRunMutation(id, async (status: 'shopping' | 'cancelled') => {
    await api.updateRun(id, { status })
    await api.notify(id, status)
  })
  const confirmPrepaid = useRunMutation(id, ({ orderId, ok }: { orderId: string; ok: boolean }) =>
    api.updateOrder(orderId, { prepaid_status: ok ? 'confirmed' : 'none' }))

  if (run.isLoading) return <Page title="Runde" back="/"><Spinner /></Page>
  if (!run.data) return <Page title="Runde" back="/"><ErrorBox error={run.error ?? 'Runde nicht gefunden'} /></Page>

  const r = run.data
  const isShopper = me.data?.id === r.shopper_id
  const mine = orders.data?.find((o) => o.user_id === me.data?.id)
  const deadlinePassed = new Date(r.order_deadline) <= new Date()
  const canOrder = r.status === 'open' && !deadlinePassed && !isShopper
  const pendingPrepay = isShopper ? (orders.data ?? []).filter((o) => o.prepaid_status === 'sent') : []

  return (
    <Page title={r.store} back={`/group/${r.group_id}`}>
      <Card className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold">{isShopper ? 'Du gehst' : `${r.shopper_name} geht`} zu {r.store}</p>
            <p className="text-sm text-stone-600">{r.group_name} · Einkauf {fmtWhen(r.shop_at)}</p>
          </div>
          <StatusBadge status={r.status} />
        </div>
        {r.status === 'open' && (
          <div className="rounded-xl bg-brand-50 px-3 py-2 text-brand-800">
            <p className="text-sm">Bestellschluss {fmtWhen(r.order_deadline)}</p>
            <p className="text-xl font-semibold">noch <Countdown to={r.order_deadline} /></p>
          </div>
        )}
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div><dt className="text-stone-500">Bezahlung</dt><dd>{PAYMENT_LABEL[r.payment_mode]}</dd></div>
          <div><dt className="text-stone-500">Limit</dt><dd>{r.max_items_per_person ? `${r.max_items_per_person} Artikel/Person` : 'keins'}</dd></div>
          <div><dt className="text-stone-500">Bestellungen</dt><dd>{stats.data?.orders ?? '–'}</dd></div>
          <div><dt className="text-stone-500">Artikel gesamt</dt><dd>{stats.data?.items ?? '–'}</dd></div>
        </dl>
        {r.note && <p className="rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-700">„{r.note}“</p>}
      </Card>

      {isShopper ? (
        <Card className="space-y-2">
          <h2 className="font-semibold">Du kaufst ein</h2>
          {r.status === 'open' && <>
            <LinkButton to={`/run/${id}/shop`} variant="secondary" className="w-full">Bisherige Liste ansehen</LinkButton>
            <Button className="w-full" busy={setStatus.isPending} onClick={() => { if (confirm('Bestellungen jetzt schließen und losgehen?')) setStatus.mutate('shopping') }}>Los geht's – Bestellungen schließen</Button>
          </>}
          {r.status === 'shopping' && <LinkButton to={`/run/${id}/shop`} className="w-full">Einkaufsmodus öffnen</LinkButton>}
          {(r.status === 'settling' || r.status === 'done') && <LinkButton to={`/run/${id}/settle`} className="w-full">Abrechnung</LinkButton>}
          {(r.status === 'open' || r.status === 'shopping') && (
            <Button variant="danger" className="w-full" busy={setStatus.isPending} onClick={() => { if (confirm('Runde absagen? Alle Besteller werden benachrichtigt.')) setStatus.mutate('cancelled') }}>Runde absagen</Button>
          )}
          <ErrorBox error={setStatus.error} />
        </Card>
      ) : (
        <Card className="space-y-3">
          <h2 className="font-semibold">Deine Bestellung</h2>
          {mine && hasItems(mine) ? (
            <ul className="space-y-1 text-sm">
              {mine.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-2">
                  <span className={i.status === 'unavailable' ? 'text-stone-400 line-through' : ''}>{i.quantity}× {i.text}</span>
                  <span className="text-stone-500">{i.status === 'bought' ? '✓' : i.status === 'unavailable' ? 'nicht da' : i.status === 'substituted' ? 'ersetzt' : ''}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-stone-500">{canOrder ? 'Noch nichts bestellt.' : 'Du hast nichts bestellt.'}</p>}
          {mine && mine.prepaid_status !== 'none' && (
            <p className="text-sm">Vorauszahlung {formatEuro(mine.prepaid_cents)}: {mine.prepaid_status === 'sent' ? 'gemeldet, wartet auf Bestätigung' : 'bestätigt ✓'}</p>
          )}
          {canOrder && <LinkButton to={`/run/${id}/order`} className="w-full">{mine && hasItems(mine) ? 'Bestellung bearbeiten' : 'Etwas bestellen'}</LinkButton>}
          {r.status === 'open' && deadlinePassed && <p className="text-sm text-stone-500">Bestellschluss ist vorbei.</p>}
          {mine && hasItems(mine) && (r.status === 'settling' || r.status === 'done') && <LinkButton to={`/run/${id}/settle`} className="w-full">Abrechnung ansehen</LinkButton>}
          {mine && hasItems(mine) && r.status === 'open' && !canOrder && r.payment_mode !== 'postpay' && <LinkButton to={`/run/${id}/order`} variant="secondary" className="w-full">Bestellung & Zahlung ansehen</LinkButton>}
          {r.status === 'cancelled' && mine?.prepaid_status && mine.prepaid_status !== 'none' && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">Die Runde wurde abgesagt. {r.shopper_name} überweist dir die {formatEuro(mine.prepaid_cents)} zurück.</p>
          )}
        </Card>
      )}

      {pendingPrepay.length > 0 && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Vorauszahlungen prüfen</h2>
          <p className="text-sm text-stone-600">Erst bestätigen, wenn das Geld am Konto ist.</p>
          {pendingPrepay.map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-2 border-t border-stone-100 pt-2">
              <span className="text-sm"><strong>{o.user_name}</strong>: {formatEuro(o.prepaid_cents)}</span>
              <div className="flex gap-1">
                <Button variant="ghost" className="text-sm" onClick={() => confirmPrepaid.mutate({ orderId: o.id, ok: false })}>Nicht da</Button>
                <Button className="text-sm" onClick={() => confirmPrepaid.mutate({ orderId: o.id, ok: true })}>Erhalten</Button>
              </div>
            </div>
          ))}
          <ErrorBox error={confirmPrepaid.error} />
        </Card>
      )}
    </Page>
  )
}
