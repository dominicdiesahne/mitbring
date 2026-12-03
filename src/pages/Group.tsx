import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { keys, useGroup, useMe } from '../api/hooks'
import { Button, Card, CopyButton, Empty, ErrorBox, LinkButton, Page, Spinner, StatusBadge, fmtWhen } from '../components/ui'

export function inviteUrl(token: string) {
  return `${location.origin}${location.pathname}#/invite/${token}`
}

export function Group() {
  const { id = '' } = useParams()
  const { data, isLoading, error } = useGroup(id)
  const me = useMe()
  const qc = useQueryClient()
  const nav = useNavigate()
  const [showPast, setShowPast] = useState(false)

  const rotate = useMutation({ mutationFn: () => api.rotateInvite(id), onSuccess: () => qc.invalidateQueries({ queryKey: keys.group(id) }) })
  const leave = useMutation({ mutationFn: () => api.leaveGroup(id), onSuccess: () => { qc.invalidateQueries({ queryKey: keys.groups }); nav('/') } })

  if (isLoading) return <Page title="Gruppe" back="/"><Spinner /></Page>
  if (!data) return <Page title="Gruppe" back="/"><ErrorBox error={error ?? 'Gruppe nicht gefunden'} /></Page>

  const { group, members, runs } = data
  const active = runs.filter((r) => ['open', 'shopping', 'settling'].includes(r.status))
  const past = runs.filter((r) => !['open', 'shopping', 'settling'].includes(r.status))
  const isAdmin = members.some((m) => m.user_id === me.data?.id && m.role === 'admin')
  const url = inviteUrl(group.invite_token)

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: `Mitbring: ${group.name}`, text: `Komm in unsere Einkaufsgruppe „${group.name}“`, url }) } catch { /* abgebrochen */ }
    }
  }

  return (
    <Page title={group.name} back="/">
      <LinkButton to={`/group/${id}/new-run`} className="w-full">Ich gehe einkaufen</LinkButton>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Aktive Runden</h2>
        {active.length === 0 && <Empty>Gerade geht niemand einkaufen.</Empty>}
        {active.map((r) => (
          <Link key={r.id} to={`/run/${r.id}`} className="block">
            <Card className="hover:border-brand-600">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{r.shopper_name} → {r.store}</p>
                  <p className="text-sm text-stone-600">{r.status === 'open' ? `Bestellschluss ${fmtWhen(r.order_deadline)}` : `Einkauf ${fmtWhen(r.shop_at)}`}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
            </Card>
          </Link>
        ))}
      </div>

      {past.length > 0 && (
        <div className="space-y-2">
          <button className="text-sm font-semibold uppercase tracking-wide text-stone-500" onClick={() => setShowPast(!showPast)}>
            Vergangene Runden ({past.length}) {showPast ? '▴' : '▾'}
          </button>
          {showPast && past.map((r) => (
            <Link key={r.id} to={`/run/${r.id}`} className="block">
              <Card className="flex items-center justify-between py-3">
                <span className="text-sm">{r.shopper_name} → {r.store} · {new Date(r.shop_at).toLocaleDateString('de-AT')}</span>
                <StatusBadge status={r.status} />
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">Mitglieder ({members.length})</h2>
        <ul className="divide-y divide-stone-100">
          {members.map((m) => (
            <li key={m.user_id} className="flex justify-between py-2 text-sm">
              <span>{m.display_name}{m.user_id === me.data?.id ? ' (du)' : ''}</span>
              {m.role === 'admin' && <span className="text-stone-500">Admin</span>}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Leute einladen</h2>
        <p className="text-sm text-stone-600">Wer den Link hat, kann der Gruppe beitreten. Nur an Leute schicken, die du kennst.</p>
        {'share' in navigator && <Button className="w-full" onClick={share}>Link teilen</Button>}
        <CopyButton value={url} label="Link kopieren" />
        {isAdmin && <Button variant="ghost" className="w-full text-sm" busy={rotate.isPending} onClick={() => rotate.mutate()}>Neuen Link erzeugen (alter wird ungültig)</Button>}
        <ErrorBox error={rotate.error} />
      </Card>

      <Button variant="danger" className="w-full" busy={leave.isPending} onClick={() => { if (confirm('Gruppe wirklich verlassen?')) leave.mutate() }}>Gruppe verlassen</Button>
      <ErrorBox error={leave.error} />
    </Page>
  )
}
