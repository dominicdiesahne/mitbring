// Wird vom Client nach einem Statuswechsel aufgerufen: { run_id, event }
// Die Funktion prüft selbst, ob der Aufrufer das darf und ob der Status stimmt.
import { adminClient, cors, euro, getVapid, json, pushTo, time } from '../_shared/push.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

type Event = 'run_created' | 'shopping' | 'unavailable' | 'settling' | 'done' | 'cancelled' | 'prepaid_sent'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const auth = req.headers.get('Authorization') ?? ''
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: { user } } = await userDb.auth.getUser()
  if (!user) return new Response('unauthorized', { status: 401, headers: cors })

  const { run_id, event, item_id } = (await req.json()) as { run_id: string; event: Event | 'vapid_public_key'; item_id?: string }
  const db = adminClient()
  if (event === 'vapid_public_key') return json({ key: (await getVapid(db)).publicKey })
  const { data: run } = await db.from('shopping_runs').select('*, shopper:profiles!shopping_runs_shopper_id_fkey(display_name)').eq('id', run_id).single()
  if (!run) return new Response('not found', { status: 404, headers: cors })

  const { data: member } = await db.from('group_members').select('user_id').eq('group_id', run.group_id).eq('user_id', user.id).maybeSingle()
  if (!member) return new Response('forbidden', { status: 403, headers: cors })

  const isShopper = run.shopper_id === user.id
  const { data: orders } = await db.from('orders').select('id, user_id, final_cents, prepaid_cents, prepaid_status, order_items(id)').eq('run_id', run_id)
  const ordererIds = (orders ?? []).filter((o) => o.order_items.length > 0).map((o) => o.user_id)
  const path = `/run/${run_id}`
  const shopper = run.shopper?.display_name ?? 'Jemand'
  let sent = 0

  switch (event) {
    case 'run_created': {
      if (!isShopper || run.status !== 'open') break
      const { data: members } = await db.from('group_members').select('user_id').eq('group_id', run.group_id).neq('user_id', user.id)
      sent = await pushTo(db, (members ?? []).map((m) => m.user_id), `${shopper} geht zu ${run.store}`, `Bestell bis ${time(run.order_deadline)}`, path)
      break
    }
    case 'shopping':
      if (!isShopper || run.status !== 'shopping') break
      sent = await pushTo(db, ordererIds, `${shopper} kauft jetzt ein`, 'Deine Bestellung ist fix.', path)
      break
    case 'unavailable': {
      if (!isShopper || !item_id) break
      const { data: item } = await db.from('order_items').select('text, status, orders(user_id, run_id)').eq('id', item_id).single()
      // deno-lint-ignore no-explicit-any
      const o = item?.orders as any
      if (!item || item.status !== 'unavailable' || o?.run_id !== run_id) break
      sent = await pushTo(db, [o.user_id], 'Nicht verfügbar', `„${item.text}“ gibt es bei ${run.store} gerade nicht.`, path)
      break
    }
    case 'settling':
      if (!isShopper || run.status !== 'settling') break
      for (const o of orders ?? []) {
        if (o.final_cents == null) continue
        const paid = o.prepaid_status === 'confirmed' ? o.prepaid_cents : 0
        const diff = o.final_cents - paid
        const text = diff > 0 ? `Noch offen: ${euro(diff)}` : diff < 0 ? `Du bekommst ${euro(-diff)} zurück` : 'Alles schon bezahlt'
        sent += await pushTo(db, [o.user_id], `Dein Betrag: ${euro(o.final_cents)}`, text, `/run/${run_id}/settle`)
      }
      break
    case 'done':
      if (run.status !== 'done') break
      sent = await pushTo(db, [run.shopper_id], 'Alles erledigt', `Die Runde ${run.store} ist abgeschlossen.`, path)
      break
    case 'cancelled':
      if (!isShopper || run.status !== 'cancelled') break
      sent = await pushTo(db, ordererIds, `${run.store}: Runde abgesagt`, 'Wer schon überwiesen hat, bekommt das Geld zurück.', path)
      break
    case 'prepaid_sent':
      if (isShopper) break
      sent = await pushTo(db, [run.shopper_id], 'Vorauszahlung gemeldet', 'Bitte im Konto prüfen und bestätigen.', path)
      break
  }
  return json({ sent })
})
