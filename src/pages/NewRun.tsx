import { useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type PaymentMode } from '../api'
import { keys } from '../api/hooks'
import { Button, Card, ErrorBox, Field, Input, Page, Select, Textarea } from '../components/ui'

export const STORES = ['Billa', 'Billa Plus', 'Spar', 'Eurospar', 'Interspar', 'Hofer', 'Lidl', 'Penny', 'MPreis', 'dm', 'Bipa']

/** Date → Wert für <input type="datetime-local"> in lokaler Zeit */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

const schema = z.object({
  store: z.string().trim().min(2, 'Geschäft eingeben').max(80),
  shop_at: z.string().min(1, 'Uhrzeit wählen'),
  order_deadline: z.string().min(1, 'Bestellschluss wählen'),
  payment_mode: z.enum(['prepay', 'postpay', 'both']),
  max_items: z.string().regex(/^\d{0,2}$/, 'Zahl bis 99'),
  note: z.string().max(500),
}).refine((v) => new Date(v.order_deadline) > new Date(), { path: ['order_deadline'], message: 'Bestellschluss muss in der Zukunft liegen' })
  .refine((v) => new Date(v.order_deadline) <= new Date(v.shop_at), { path: ['order_deadline'], message: 'Bestellschluss muss vor dem Einkauf sein' })
type Form = z.infer<typeof schema>

export const PAYMENT_LABEL: Record<PaymentMode, string> = {
  both: 'Vorab oder nachher',
  prepay: 'Nur vorab per Überweisung',
  postpay: 'Nur nachher',
}

export function NewRun() {
  const { id: groupId = '' } = useParams()
  const nav = useNavigate()
  const qc = useQueryClient()
  const payout = useQuery({ queryKey: keys.payout, queryFn: api.getMyPayout })
  const now = Date.now()
  const { register, handleSubmit, watch, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      store: 'Billa', payment_mode: 'both', max_items: '', note: '',
      shop_at: local(new Date(now + 90 * 60_000)), order_deadline: local(new Date(now + 60 * 60_000)),
    },
  })
  const mode = watch('payment_mode')

  const create = useMutation({
    mutationFn: (v: Form) => api.createRun({
      group_id: groupId,
      store: v.store.trim(),
      shop_at: new Date(v.shop_at).toISOString(),
      order_deadline: new Date(v.order_deadline).toISOString(),
      payment_mode: v.payment_mode,
      max_items_per_person: v.max_items ? Number(v.max_items) : null,
      note: v.note.trim() || null,
    }),
    onSuccess: (runId) => {
      api.notify(runId, 'run_created')
      qc.invalidateQueries({ queryKey: keys.group(groupId) })
      qc.invalidateQueries({ queryKey: keys.groups })
      nav(`/run/${runId}`, { replace: true })
    },
  })

  return (
    <Page title="Ich gehe einkaufen" back>
      <Card>
        <form className="space-y-4" onSubmit={handleSubmit((v) => create.mutate(v))}>
          <Field label="Geschäft" error={errors.store?.message} hint="Aus der Liste wählen oder frei eintippen, z. B. „Billa Hauptstraße“">
            <Input list="stores" {...register('store')} />
            <datalist id="stores">{STORES.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label="Ich gehe um" error={errors.shop_at?.message}>
            <Input type="datetime-local" {...register('shop_at')} />
          </Field>
          <Field label="Bestellschluss" error={errors.order_deadline?.message}>
            <Input type="datetime-local" {...register('order_deadline')} />
          </Field>
          <Field label="Bezahlung">
            <Select {...register('payment_mode')}>
              {(Object.keys(PAYMENT_LABEL) as PaymentMode[]).map((m) => <option key={m} value={m}>{PAYMENT_LABEL[m]}</option>)}
            </Select>
          </Field>
          {mode !== 'postpay' && payout.data === null && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Du hast noch keine IBAN im Profil. Ohne IBAN sehen die anderen keine Überweisungsdaten.</p>
          )}
          <Field label="Max. Artikel pro Person (optional)" error={errors.max_items?.message}>
            <Input inputMode="numeric" placeholder="kein Limit" {...register('max_items')} />
          </Field>
          <Field label="Notiz (optional)">
            <Textarea rows={2} placeholder="z. B. Nur was in einen Rucksack passt" {...register('note')} />
          </Field>
          <Button className="w-full" busy={create.isPending}>Runde ankündigen</Button>
          <ErrorBox error={create.error} />
        </form>
      </Card>
    </Page>
  )
}
