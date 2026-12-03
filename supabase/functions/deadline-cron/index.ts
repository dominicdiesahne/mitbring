// Läuft jede Minute (Supabase Cron). Erinnert 15 Minuten vor Bestellschluss,
// setzt Runden nach Fristablauf auf 'shopping' und löscht Bon-Fotos nach 90 Tagen.
import { adminClient, pushTo, secret, time } from '../_shared/push.ts'

Deno.serve(async (req) => {
  const db = adminClient()
  const cronSecret = await secret(db, 'cron_secret')
  if (!cronSecret || req.headers.get('Authorization') !== `Bearer ${cronSecret}`) {
    return new Response('forbidden', { status: 403 })
  }
  const now = new Date()
  const in15 = new Date(now.getTime() + 15 * 60_000).toISOString()

  // 1. Erinnerung
  const { data: soon } = await db.from('shopping_runs').select('id, group_id, shopper_id, store, order_deadline')
    .eq('status', 'open').eq('reminder_sent', false).lte('order_deadline', in15).gt('order_deadline', now.toISOString())
  for (const r of soon ?? []) {
    const { data: members } = await db.from('group_members').select('user_id').eq('group_id', r.group_id)
    const { data: orders } = await db.from('orders').select('user_id, order_items(id)').eq('run_id', r.id)
    const ordered = new Set((orders ?? []).filter((o) => o.order_items.length > 0).map((o) => o.user_id))
    const targets = (members ?? []).map((m) => m.user_id).filter((u) => u !== r.shopper_id && !ordered.has(u))
    await pushTo(db, targets, `Noch 15 Minuten für ${r.store}`, `Bestellschluss um ${time(r.order_deadline)}`, `/run/${r.id}`)
    await db.from('shopping_runs').update({ reminder_sent: true }).eq('id', r.id)
  }

  // 2. Frist abgelaufen → shopping
  const { data: due } = await db.from('shopping_runs').update({ status: 'shopping' })
    .eq('status', 'open').lte('order_deadline', now.toISOString()).select('id, shopper_id, store')
  for (const r of due ?? []) {
    await pushTo(db, [r.shopper_id], 'Bestellschluss erreicht', `Die Liste für ${r.store} ist fertig.`, `/run/${r.id}/shop`)
  }

  // 3. Bon-Fotos nach 90 Tagen löschen (einmal pro Stunde reicht)
  let deleted = 0
  if (now.getUTCMinutes() === 0) {
    const cutoff = new Date(now.getTime() - 90 * 86_400_000).toISOString()
    const { data: old } = await db.from('shopping_runs').select('id, receipt_path').not('receipt_path', 'is', null).lt('shop_at', cutoff)
    const paths = (old ?? []).map((r) => r.receipt_path as string)
    if (paths.length) {
      await db.storage.from('receipts').remove(paths)
      await db.from('shopping_runs').update({ receipt_path: null }).in('id', (old ?? []).map((r) => r.id))
      deleted = paths.length
    }
  }
  return new Response(JSON.stringify({ reminded: soon?.length ?? 0, started: due?.length ?? 0, deleted }))
})
