// Löscht das eigene Konto sofort: auth.users → profiles, payout_details, Mitgliedschaften (cascade)
import { adminClient, cors, json } from '../_shared/push.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: { user } } = await userDb.auth.getUser()
  if (!user) return new Response('unauthorized', { status: 401, headers: cors })
  const db = adminClient()
  // Gruppen, die nur noch diesem Nutzer gehören, mitlöschen
  await db.from('groups').update({ created_by: null }).eq('created_by', user.id)
  const { error } = await db.auth.admin.deleteUser(user.id)
  if (error) return new Response(error.message, { status: 500, headers: cors })
  return json({ ok: true })
})
