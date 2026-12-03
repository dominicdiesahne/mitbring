import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { keys, useMe } from '../api/hooks'
import { IBAN_ERROR, formatIban, isValidIban, normalizeIban } from '../lib/iban'
import { Button, Card, ErrorBox, Field, Input, Page, Spinner } from '../components/ui'
import { InstallHint, PushToggle } from '../components/PushToggle'

const payoutSchema = z.object({
  account_holder: z.string().trim().min(2, 'Name des Kontoinhabers eingeben').max(70),
  iban: z.string().refine(isValidIban, IBAN_ERROR),
})
type PayoutForm = z.infer<typeof payoutSchema>

export function Profile() {
  const qc = useQueryClient()
  const me = useMe()
  const payout = useQuery({ queryKey: keys.payout, queryFn: api.getMyPayout })
  const [name, setName] = useState('')
  useEffect(() => { if (me.data) setName(me.data.display_name) }, [me.data])

  const saveName = useMutation({
    mutationFn: () => api.updateMyProfile(name.trim()),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  })

  const form = useForm<PayoutForm>({ resolver: zodResolver(payoutSchema), values: payout.data ? { ...payout.data, iban: formatIban(payout.data.iban) } : undefined })
  const savePayout = useMutation({
    mutationFn: (v: PayoutForm | null) => api.setMyPayout(v && { account_holder: v.account_holder.trim(), iban: normalizeIban(v.iban) }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: keys.payout }); if (!v) form.reset({ iban: '', account_holder: '' }) },
  })

  const [confirmDelete, setConfirmDelete] = useState(false)
  const del = useMutation({ mutationFn: api.deleteAccount })

  if (me.isLoading || payout.isLoading) return <Page title="Profil" back="/"><Spinner /></Page>
  return (
    <Page title="Profil" back="/">
      <Card>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveName.mutate() }}>
          <Field label="Dein Name (sehen die anderen)">
            <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button className="w-full" variant="secondary" busy={saveName.isPending} disabled={!name.trim() || name === me.data?.display_name}>
            {saveName.isSuccess && name === me.data?.display_name ? 'Gespeichert ✓' : 'Name speichern'}
          </Button>
          <ErrorBox error={saveName.error} />
        </form>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Bankverbindung (optional)</h2>
        <p className="mb-3 text-sm text-stone-600">Brauchst du nur, wenn du selbst einkaufen gehst und andere dir vorab oder danach überweisen sollen. Sichtbar nur für Mitglieder einer laufenden Runde von dir.</p>
        <form className="space-y-3" onSubmit={form.handleSubmit((v) => savePayout.mutate(v))}>
          <Field label="Kontoinhaber" error={form.formState.errors.account_holder?.message}>
            <Input autoComplete="name" {...form.register('account_holder')} />
          </Field>
          <Field label="IBAN" error={form.formState.errors.iban?.message}>
            <Input autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="AT.. .... .... .... ...." className="font-mono"
              {...form.register('iban', { onBlur: (e) => form.setValue('iban', formatIban(e.target.value)) })} />
          </Field>
          <Button className="w-full" busy={savePayout.isPending}>{savePayout.isSuccess ? 'Gespeichert ✓' : 'Bankverbindung speichern'}</Button>
          {payout.data && <Button type="button" variant="ghost" className="w-full text-sm" onClick={() => savePayout.mutate(null)}>Bankverbindung entfernen</Button>}
          <ErrorBox error={savePayout.error} />
        </form>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Benachrichtigungen</h2>
        <PushToggle />
        <InstallHint />
      </Card>

      <Card className="space-y-3">
        <Button variant="secondary" className="w-full" onClick={() => api.signOut()}>Abmelden</Button>
        {!confirmDelete ? (
          <Button variant="danger" className="w-full" onClick={() => setConfirmDelete(true)}>Konto löschen</Button>
        ) : (
          <div className="space-y-2 rounded-xl bg-red-50 p-3">
            <p className="text-sm text-red-900">Profil, IBAN, Mitgliedschaften und deine Runden werden sofort und endgültig gelöscht.</p>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setConfirmDelete(false)}>Abbrechen</Button>
              <Button variant="danger" className="flex-1" busy={del.isPending} onClick={() => del.mutate()}>Endgültig löschen</Button>
            </div>
            <ErrorBox error={del.error} />
          </div>
        )}
        <p className="text-center text-xs text-stone-500"><Link to="/privacy" className="underline">Datenschutz</Link></p>
      </Card>
    </Page>
  )
}
