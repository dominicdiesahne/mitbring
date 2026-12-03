import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { keys, useGroups } from '../api/hooks'
import { Button, Card, Empty, ErrorBox, Input, Page, Spinner, StatusBadge, fmtWhen } from '../components/ui'

export function Groups() {
  const { data, isLoading, error } = useGroups()
  const [name, setName] = useState('')
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const qc = useQueryClient()
  const create = useMutation({
    mutationFn: () => api.createGroup(name.trim()),
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: keys.groups }); nav(`/group/${id}`) },
  })
  const runs = (data ?? []).flatMap((g) => g.open_runs).sort((a, b) => a.order_deadline.localeCompare(b.order_deadline))

  return (
    <Page title="Mitbring" action={
      <Link to="/profile" aria-label="Profil" className="rounded-full p-2 text-stone-600 hover:bg-stone-100">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
      </Link>
    }>
      {api.mode === 'demo' && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Demo-Modus – Daten nur in diesem Browser.</p>}
      {isLoading ? <Spinner /> : <ErrorBox error={error} />}

      {runs.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Aktive Runden</h2>
          {runs.map((r) => (
            <Link key={r.id} to={`/run/${r.id}`} className="block">
              <Card className="hover:border-brand-600">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{r.shopper_name} → {r.store}</p>
                    <p className="text-sm text-stone-600">{r.group_name} · {r.status === 'open' ? `bestellen bis ${fmtWhen(r.order_deadline)}` : fmtWhen(r.shop_at)}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Gruppen</h2>
        {data && data.length === 0 && <Empty>Noch keine Gruppe. Erstelle eine oder öffne einen Einladungslink.</Empty>}
        {data?.map((g) => (
          <Link key={g.id} to={`/group/${g.id}`} className="block">
            <Card className="flex items-center justify-between hover:border-brand-600">
              <span className="font-medium">{g.name}</span>
              <span className="text-sm text-stone-500">{g.open_runs.length ? `${g.open_runs.length} aktiv` : ''} ›</span>
            </Card>
          </Link>
        ))}
      </div>

      {open ? (
        <Card>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate() }}>
            <Input autoFocus placeholder="z. B. WG Kampstraße" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <div className="flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setOpen(false)}>Abbrechen</Button>
              <Button className="flex-1" busy={create.isPending} disabled={!name.trim()}>Erstellen</Button>
            </div>
            <ErrorBox error={create.error} />
          </form>
        </Card>
      ) : (
        <Button className="w-full" onClick={() => setOpen(true)}>Gruppe erstellen</Button>
      )}
    </Page>
  )
}
