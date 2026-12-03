import { createClient } from '@supabase/supabase-js'
import type { Backend, Item, Order, Run } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any

const RUN_SELECT = '*, shopper:profiles!shopping_runs_shopper_id_fkey(display_name), group:groups(name)'

function toRun(r: Row): Run {
  const { shopper, group, reminder_sent: _r, ...rest } = r
  return { ...rest, shopper_name: shopper?.display_name ?? '?', group_name: group?.name }
}
function toOrder(o: Row): Order {
  const { order_items, profile, ...rest } = o
  return {
    ...rest,
    user_name: profile?.display_name ?? '?',
    items: [...(order_items ?? [])].sort((a: Item, b: Item) => a.created_at.localeCompare(b.created_at)),
  }
}
function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}
/** Für .single(): Zeile muss da sein */
function must<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  const d = check(res)
  if (d == null) throw new Error('Nicht gefunden')
  return d as NonNullable<T>
}

export function createSupabaseBackend(url: string, key: string): Backend {
  const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } })

  const uid = async () => {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('Nicht angemeldet')
    return id
  }

  return {
    mode: 'supabase',
    async getUserId() {
      const { data } = await sb.auth.getSession()
      return data.session?.user.id ?? null
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(s?.user.id ?? null))
      return () => data.subscription.unsubscribe()
    },
    async sendCode(email) {
      const { error } = await sb.auth.signInWithOtp({
        email,
        // PKCE: der Link kommt mit ?code=… zurück, das stört den HashRouter nicht
        options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname },
      })
      if (error) throw new Error(error.message)
    },
    async verifyCode(email, code) {
      const { error } = await sb.auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw new Error('Code stimmt nicht oder ist abgelaufen')
    },
    async signOut() {
      await sb.auth.signOut()
    },

    async getMyProfile() {
      return must(await sb.from('profiles').select('id, display_name').eq('id', await uid()).single())
    },
    async updateMyProfile(name) {
      check(await sb.from('profiles').update({ display_name: name }).eq('id', await uid()))
    },
    async getMyPayout() {
      return check(await sb.from('payout_details').select('iban, account_holder').eq('user_id', await uid()).maybeSingle())
    },
    async setMyPayout(p) {
      const id = await uid()
      if (!p) check(await sb.from('payout_details').delete().eq('user_id', id))
      else check(await sb.from('payout_details').upsert({ user_id: id, ...p, updated_at: new Date().toISOString() }))
    },
    async deleteAccount() {
      const { error } = await sb.functions.invoke('delete-account', { method: 'POST' })
      if (error) throw new Error('Löschen fehlgeschlagen')
      await sb.auth.signOut()
    },
    async savePushSubscription(sub) {
      check(await sb.from('profiles').update({ push_subscription: sub }).eq('id', await uid()))
    },

    async vapidPublicKey() {
      const { data, error } = await sb.functions.invoke('notify', { body: { event: 'vapid_public_key' } })
      if (error) return null
      return (data as { key?: string })?.key ?? null
    },

    async listGroups() {
      const rows = check(await sb.from('groups').select(`id, name, invite_token, created_by, shopping_runs(${RUN_SELECT})`).order('created_at'))
      return (rows as Row[]).map(({ shopping_runs, ...g }) => ({
        ...g,
        open_runs: (shopping_runs ?? []).map(toRun).filter((r: Run) => ['open', 'shopping', 'settling'].includes(r.status)),
      }))
    },
    async createGroup(name) {
      const g = must(await sb.from('groups').insert({ name, created_by: await uid() }).select('id').single())
      return g.id
    },
    async getGroup(id) {
      const [g, m, r] = await Promise.all([
        sb.from('groups').select('id, name, invite_token, created_by').eq('id', id).single(),
        sb.from('group_members').select('user_id, role, profile:profiles(display_name)').eq('group_id', id),
        sb.from('shopping_runs').select(RUN_SELECT).eq('group_id', id).order('shop_at', { ascending: false }).limit(50),
      ])
      return {
        group: must(g),
        members: (check(m) as Row[]).map((x) => ({ user_id: x.user_id, role: x.role, display_name: x.profile?.display_name ?? '?' })),
        runs: (check(r) as Row[]).map(toRun),
      }
    },
    async getInvite(token) {
      const rows = check(await sb.rpc('get_invite', { p_token: token })) as Row[]
      return rows[0] ?? null
    },
    async joinGroup(token) {
      return check(await sb.rpc('join_group', { p_token: token })) as string
    },
    async rotateInvite(groupId) {
      return check(await sb.rpc('rotate_invite', { p_group: groupId })) as string
    },
    async leaveGroup(groupId) {
      check(await sb.from('group_members').delete().eq('group_id', groupId).eq('user_id', await uid()))
    },

    async createRun(input) {
      const r = must(await sb.from('shopping_runs').insert({ ...input, shopper_id: await uid() }).select('id').single())
      return r.id
    },
    async getRun(id) {
      return toRun(must(await sb.from('shopping_runs').select(RUN_SELECT).eq('id', id).single()))
    },
    async updateRun(id, patch) {
      check(await sb.from('shopping_runs').update(patch).eq('id', id))
    },
    async getRunStats(id) {
      const rows = check(await sb.rpc('run_order_stats', { p_run: id })) as Row[]
      return rows[0] ?? { orders: 0, items: 0 }
    },
    async getOrders(runId) {
      const rows = check(await sb.from('orders').select('*, order_items(*), profile:profiles(display_name)').eq('run_id', runId))
      return (rows as Row[]).map(toOrder)
    },
    async ensureMyOrder(runId) {
      const id = await uid()
      const sel = '*, order_items(*), profile:profiles(display_name)'
      const existing = check(await sb.from('orders').select(sel).eq('run_id', runId).eq('user_id', id).maybeSingle())
      if (existing) return toOrder(existing)
      return toOrder(must(await sb.from('orders').insert({ run_id: runId, user_id: id }).select(sel).single()))
    },
    async updateOrder(id, patch) {
      check(await sb.from('orders').update(patch).eq('id', id))
    },
    async addItem(orderId, item) {
      check(await sb.from('order_items').insert({ order_id: orderId, ...item }))
    },
    async updateItem(id, patch) {
      check(await sb.from('order_items').update(patch).eq('id', id))
    },
    async deleteItem(id) {
      check(await sb.from('order_items').delete().eq('id', id))
    },

    async getShopperPayout(runId) {
      const rows = check(await sb.rpc('get_shopper_payout', { p_run_id: runId })) as Row[]
      return rows[0] ?? null
    },
    async uploadReceipt(runId, file) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
      const path = `${runId}/bon-${Date.now()}.${ext}`
      const { error } = await sb.storage.from('receipts').upload(path, file, { contentType: file.type, upsert: false })
      if (error) throw new Error(error.message)
      return path
    },
    async receiptUrl(path) {
      const { data, error } = await sb.storage.from('receipts').createSignedUrl(path, 3600)
      if (error) throw new Error(error.message)
      return data.signedUrl
    },
    async notify(runId, event, itemId) {
      // Push ist ein Extra: Fehler hier sollen nichts blockieren
      try {
        await sb.functions.invoke('notify', { body: { run_id: runId, event, item_id: itemId } })
      } catch { /* ignorieren */ }
    },
    subscribeRun(runId, onChange) {
      // order_items hat keine run_id-Spalte; RLS filtert ohnehin auf sichtbare Zeilen.
      const ch = sb
        .channel(`run-${runId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `run_id=eq.${runId}` }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_runs', filter: `id=eq.${runId}` }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, onChange)
        .subscribe()
      return () => { sb.removeChannel(ch) }
    },
  }
}
