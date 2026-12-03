// Gemeinsame Helfer für Edge Functions (Deno)
import webpush from 'npm:web-push@3.6.7'
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
}

export const APP_URL = Deno.env.get('APP_URL') ?? 'https://dominicdiesahne.github.io/mitbring/'

/** Geheimnis aus private.app_secrets (nur Service-Rolle) */
export async function secret(db: SupabaseClient, name: string): Promise<string | null> {
  const { data } = await db.rpc('app_secret', { p_name: name })
  return (data as string | null) ?? null
}

/** VAPID-Schlüssel: beim ersten Aufruf erzeugen und in der Datenbank ablegen */
let vapid: { publicKey: string; privateKey: string } | null = null
export async function getVapid(db: SupabaseClient) {
  if (vapid) return vapid
  // Ein Eintrag mit beiden Schlüsseln, damit gleichzeitige Erstaufrufe kein gemischtes Paar erzeugen
  let stored = await secret(db, 'vapid')
  if (!stored) {
    const k = webpush.generateVAPIDKeys()
    stored = (await db.rpc('app_secret_init', { p_name: 'vapid', p_value: JSON.stringify(k) })).data as string
  }
  const { publicKey: pub, privateKey: priv } = JSON.parse(stored) as { publicKey: string; privateKey: string }
  if (!pub || !priv) throw new Error('VAPID-Schlüssel fehlen')
  vapid = { publicKey: pub, privateKey: priv }
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:mitbring@users.noreply.github.com', pub, priv)
  return vapid
}

/** Schickt eine Nachricht an alle Nutzer, die ein Push-Abo haben. Abgelaufene Abos werden gelöscht. */
export async function pushTo(db: SupabaseClient, userIds: string[], title: string, body: string, path: string) {
  if (userIds.length === 0) return 0
  await getVapid(db)
  const { data } = await db.from('profiles').select('id, push_subscription').in('id', userIds).not('push_subscription', 'is', null)
  let sent = 0
  await Promise.all((data ?? []).map(async (p) => {
    try {
      await webpush.sendNotification(p.push_subscription, JSON.stringify({ title, body, url: APP_URL + '#' + path }))
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await db.from('profiles').update({ push_subscription: null }).eq('id', p.id)
    }
  }))
  return sent
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

export const euro = (cents: number) => (cents / 100).toLocaleString('de-AT', { style: 'currency', currency: 'EUR' })
export const time = (iso: string) => new Date(iso).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vienna' })
