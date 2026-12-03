import { useNavigate, useParams } from 'react-router-dom'
import { api, type Item, type ItemStatus } from '../api'
import { useMe, useOrders, useRun, useRunLive, useRunMutation } from '../api/hooks'
import { categoryOrder } from '../lib/categories'
import { Button, Card, Empty, ErrorBox, Page, Spinner, StatusBadge } from '../components/ui'
import { SUB_LABEL } from './Run'

type Row = Item & { who: string }

export function Shop() {
  const { id = '' } = useParams()
  useRunLive(id)
  const run = useRun(id)
  const orders = useOrders(id)
  const me = useMe()
  const nav = useNavigate()

  const setItem = useRunMutation(id, async ({ item, status }: { item: Row; status: ItemStatus }) => {
    await api.updateItem(item.id, { status })
    if (status === 'unavailable') await api.notify(id, 'unavailable', item.id)
  })
  const setStatus = useRunMutation(id, async (status: 'shopping' | 'settling') => {
    await api.updateRun(id, { status })
    if (status === 'shopping') await api.notify(id, 'shopping')
  })

  if (run.isLoading || orders.isLoading) return <Page title="Einkaufsmodus" back={`/run/${id}`}><Spinner /></Page>
  const r = run.data
  if (!r) return <Page title="Einkaufsmodus" back={`/run/${id}`}><ErrorBox error={run.error ?? 'Nicht gefunden'} /></Page>
  if (r.shopper_id !== me.data?.id) return <Page title="Einkaufsmodus" back={`/run/${id}`}><p>Nur {r.shopper_name} sieht die Einkaufsliste.</p></Page>

  const rows: Row[] = (orders.data ?? []).flatMap((o) => o.items.map((i) => ({ ...i, who: o.user_name })))
  const groups = new Map<string, Row[]>()
  for (const row of [...rows].sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.text.localeCompare(b.text, 'de'))) {
    const k = row.category || 'Sonstiges'
    groups.set(k, [...(groups.get(k) ?? []), row])
  }
  const done = rows.filter((x) => x.status !== 'open').length
  const canTick = r.status === 'shopping'

  return (
    <Page title={`Einkauf ${r.store}`} back={`/run/${id}`} action={<StatusBadge status={r.status} />}>
      {r.status === 'open' && (
        <Card className="space-y-2 bg-brand-50">
          <p className="text-sm">Bestellungen sind noch offen. Die Liste kann sich noch ändern.</p>
          <Button className="w-full" busy={setStatus.isPending} onClick={() => { if (confirm('Bestellungen jetzt schließen?')) setStatus.mutate('shopping') }}>Los geht's – Bestellungen schließen</Button>
        </Card>
      )}

      {rows.length > 0 && (
        <div>
          <div className="mb-1 flex justify-between text-sm text-stone-600"><span>{done} von {rows.length} erledigt</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-stone-200"><div className="h-full bg-brand-600 transition-all" style={{ width: `${(done / rows.length) * 100}%` }} /></div>
        </div>
      )}
      {rows.length === 0 && <Empty>Noch niemand hat etwas bestellt.</Empty>}

      {[...groups.entries()].map(([cat, items]) => (
        <section key={cat}>
          <h2 className="mb-1 px-1 text-sm font-semibold uppercase tracking-wide text-stone-500">{cat}</h2>
          <Card className="divide-y divide-stone-100 p-0">
            {items.map((i) => {
              const ticked = i.status === 'bought' || i.status === 'substituted'
              return (
                <div key={i.id} className={`flex items-start gap-3 px-4 py-3 ${i.status !== 'open' ? 'bg-stone-50' : ''}`}>
                  <button
                    aria-label={ticked ? `${i.text} wieder offen` : `${i.text} abhaken`}
                    disabled={!canTick}
                    onClick={() => setItem.mutate({ item: i, status: ticked ? 'open' : 'bought' })}
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${ticked ? 'border-brand-600 bg-brand-600 text-white' : 'border-stone-300 bg-white'} disabled:opacity-50`}
                  >{ticked ? '✓' : ''}</button>
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${i.status === 'unavailable' ? 'text-stone-400 line-through' : ticked ? 'text-stone-500' : ''}`}>
                      {i.quantity > 1 && <span className="mr-1 rounded bg-stone-200 px-1.5 text-sm">{i.quantity}×</span>}{i.text}
                    </p>
                    <p className="text-xs text-stone-500">für <strong>{i.who}</strong> · {SUB_LABEL[i.substitute]}{i.note ? ` · ${i.note}` : ''}</p>
                    {i.status === 'unavailable' && <p className="text-xs text-red-700">nicht verfügbar</p>}
                    {i.status === 'substituted' && <p className="text-xs text-amber-700">ersetzt</p>}
                  </div>
                  {canTick && i.status === 'open' && (
                    <div className="flex flex-col gap-1">
                      <button className="rounded-lg border border-stone-300 px-2 py-1 text-xs" onClick={() => setItem.mutate({ item: i, status: 'unavailable' })}>nicht da</button>
                      {i.substitute === 'similar' && <button className="rounded-lg border border-stone-300 px-2 py-1 text-xs" onClick={() => setItem.mutate({ item: i, status: 'substituted' })}>ersetzt</button>}
                    </div>
                  )}
                  {canTick && i.status === 'unavailable' && <button className="text-xs text-stone-500 underline" onClick={() => setItem.mutate({ item: i, status: 'open' })}>rückgängig</button>}
                </div>
              )
            })}
          </Card>
        </section>
      ))}
      <ErrorBox error={setItem.error ?? setStatus.error} />

      {r.status === 'shopping' && (
        <Button className="w-full" busy={setStatus.isPending} onClick={() => {
          const open = rows.length - done
          if (open > 0 && !confirm(`${open} Artikel sind noch offen. Trotzdem fertig?`)) return
          setStatus.mutate('settling', { onSuccess: () => nav(`/run/${id}/settle`) })
        }}>Einkauf fertig → Abrechnung</Button>
      )}
      {r.status === 'settling' && <Button className="w-full" onClick={() => nav(`/run/${id}/settle`)}>Zur Abrechnung</Button>}
    </Page>
  )
}
