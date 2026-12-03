// Demo-Backend: alles liegt im localStorage dieses Browsers. Kein Server, kein echtes Geld.
// Spielt die wichtigsten Regeln der Datenbank nach (Fristen, wer was ändern darf),
// damit sich die App vor dem Supabase-Setup ehrlich testen lässt.
import type { Backend, Group, Item, Member, Order, Payout, Run } from './types'

interface User { id: string; email: string; display_name: string; push: PushSubscriptionJSON | null }
interface DbOrder extends Omit<Order, 'user_name' | 'items'> {}
interface Db {
  users: User[]
  payouts: Record<string, Payout>
  groups: Group[]
  members: { group_id: string; user_id: string; role: 'admin' | 'member' }[]
  runs: (Omit<Run, 'shopper_name' | 'group_name'>)[]
  orders: DbOrder[]
  items: Item[]
  receipts: Record<string, string> // Pfad → data:-URL
}

const KEY = 'mitbring-demo-db'
const SESSION = 'mitbring-demo-session'
const PENDING = 'mitbring-demo-pending'
export const DEMO_CODE = '123456'

const id = () => crypto.randomUUID()
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
const now = () => new Date().toISOString()
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

const empty = (): Db => ({ users: [], payouts: {}, groups: [], members: [], runs: [], orders: [], items: [], receipts: {} })
const load = (): Db => {
  try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return empty() }
}
const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mitbring-demo') : null
const listeners = new Set<() => void>()
bus?.addEventListener('message', () => listeners.forEach((l) => l()))
function save(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db))
  bus?.postMessage('change')
  queueMicrotask(() => listeners.forEach((l) => l()))
}

function seed(db: Db, me: string) {
  const anna: User = { id: id(), email: 'anna@demo.local', display_name: 'Anna', push: null }
  const max: User = { id: id(), email: 'max@demo.local', display_name: 'Max', push: null }
  db.users.push(anna, max)
  db.payouts[anna.id] = { iban: 'AT611904300234573201', account_holder: 'Anna Muster' }
  const g: Group = { id: id(), name: 'WG Demo', invite_token: token(), created_by: anna.id }
  db.groups.push(g)
  db.members.push({ group_id: g.id, user_id: anna.id, role: 'admin' }, { group_id: g.id, user_id: max.id, role: 'member' }, { group_id: g.id, user_id: me, role: 'member' })
  const t = Date.now()
  const run = {
    id: id(), group_id: g.id, shopper_id: anna.id, store: 'Billa Hauptstraße',
    shop_at: new Date(t + 3 * 3600e3).toISOString(), order_deadline: new Date(t + 2 * 3600e3).toISOString(),
    payment_mode: 'both' as const, max_items_per_person: 10, note: 'Bringe alles bis 19 Uhr vorbei.',
    status: 'open' as const, receipt_path: null, receipt_total_cents: null, created_at: now(),
  }
  db.runs.push(run)
  const o: DbOrder = { id: id(), run_id: run.id, user_id: max.id, estimate_cents: 650, prepaid_cents: 0, prepaid_status: 'none', final_cents: null, settled: false, received: false }
  db.orders.push(o)
  for (const [text, quantity, category] of [['Milch 3,5 %', 2, 'Kühlregal'], ['Bananen', 1, 'Obst & Gemüse'], ['Semmeln', 4, 'Brot & Gebäck']] as const) {
    db.items.push({ id: id(), order_id: o.id, text, quantity, note: null, substitute: 'similar', category, status: 'open', created_at: now() })
  }
}

export function createDemoBackend(): Backend {
  const me = () => {
    const u = localStorage.getItem(SESSION)
    if (!u) throw new Error('Nicht angemeldet')
    return u
  }
  const authCbs = new Set<(uid: string | null) => void>()
  const name = (db: Db, uid: string) => db.users.find((u) => u.id === uid)?.display_name ?? '?'
  const isMember = (db: Db, gid: string, uid = me()) => db.members.some((m) => m.group_id === gid && m.user_id === uid)
  const runOf = (db: Db, rid: string) => {
    const r = db.runs.find((x) => x.id === rid)
    if (!r || !isMember(db, r.group_id)) throw new Error('Runde nicht gefunden')
    return r
  }
  const toRun = (db: Db, r: Db['runs'][number]): Run => ({ ...r, shopper_name: name(db, r.shopper_id), group_name: db.groups.find((g) => g.id === r.group_id)?.name })
  const accepts = (r: Db['runs'][number]) => r.status === 'open' && new Date(r.order_deadline) > new Date()
  const toOrder = (db: Db, o: DbOrder): Order => ({
    ...o, user_name: name(db, o.user_id),
    items: db.items.filter((i) => i.order_id === o.id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
  })
  /** Frist abgelaufen → wie der Cron-Job auf 'shopping' setzen */
  const tick = (db: Db) => {
    let changed = false
    for (const r of db.runs) if (r.status === 'open' && new Date(r.order_deadline) <= new Date()) { r.status = 'shopping'; changed = true }
    if (changed) save(db)
    return db
  }
  const db = () => tick(load())
  const finishIfDone = (d: Db, runId: string) => {
    const r = d.runs.find((x) => x.id === runId)!
    if (r.status !== 'settling') return
    const relevant = d.orders.filter((o) => o.run_id === runId && d.items.some((i) => i.order_id === o.id))
    if (relevant.every((o) => o.settled && o.received)) r.status = 'done'
  }

  return {
    mode: 'demo',
    async getUserId() { return localStorage.getItem(SESSION) },
    onAuthChange(cb) { authCbs.add(cb); return () => authCbs.delete(cb) },
    async sendCode(email) {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-Mail-Adresse prüfen')
      localStorage.setItem(PENDING, email.toLowerCase())
    },
    async verifyCode(email, code) {
      if (code !== DEMO_CODE || localStorage.getItem(PENDING) !== email.toLowerCase()) throw new Error('Code stimmt nicht oder ist abgelaufen')
      const d = load()
      let u = d.users.find((x) => x.email === email.toLowerCase())
      if (!u) {
        u = { id: id(), email: email.toLowerCase(), display_name: email.split('@')[0], push: null }
        d.users.push(u)
        if (d.groups.length === 0) seed(d, u.id)
      }
      save(d)
      localStorage.setItem(SESSION, u.id)
      localStorage.removeItem(PENDING)
      authCbs.forEach((cb) => cb(u!.id))
    },
    async signOut() {
      localStorage.removeItem(SESSION)
      authCbs.forEach((cb) => cb(null))
    },

    async getMyProfile() {
      const d = db(); const u = d.users.find((x) => x.id === me())
      if (!u) throw new Error('Profil fehlt')
      return { id: u.id, display_name: u.display_name }
    },
    async updateMyProfile(n) {
      const d = load(); d.users.find((x) => x.id === me())!.display_name = n; save(d)
    },
    async getMyPayout() { return clone(load().payouts[me()] ?? null) },
    async setMyPayout(p) {
      const d = load(); if (p) d.payouts[me()] = p; else delete d.payouts[me()]; save(d)
    },
    async deleteAccount() {
      const d = load(); const uid = me()
      d.users = d.users.filter((u) => u.id !== uid)
      delete d.payouts[uid]
      d.members = d.members.filter((m) => m.user_id !== uid)
      const runIds = new Set(d.runs.filter((r) => r.shopper_id === uid).map((r) => r.id))
      d.runs = d.runs.filter((r) => !runIds.has(r.id))
      const orderIds = new Set(d.orders.filter((o) => o.user_id === uid || runIds.has(o.run_id)).map((o) => o.id))
      d.orders = d.orders.filter((o) => !orderIds.has(o.id))
      d.items = d.items.filter((i) => !orderIds.has(i.order_id))
      save(d)
      await this.signOut()
    },
    async savePushSubscription(sub) {
      const d = load(); d.users.find((x) => x.id === me())!.push = sub; save(d)
    },

    async vapidPublicKey() { return null },

    async listGroups() {
      const d = db(); const uid = me()
      return d.groups.filter((g) => isMember(d, g.id, uid)).map((g) => ({
        ...clone(g),
        open_runs: d.runs.filter((r) => r.group_id === g.id && ['open', 'shopping', 'settling'].includes(r.status)).map((r) => toRun(d, r)),
      }))
    },
    async createGroup(n) {
      const d = load(); const g: Group = { id: id(), name: n, invite_token: token(), created_by: me() }
      d.groups.push(g); d.members.push({ group_id: g.id, user_id: me(), role: 'admin' }); save(d)
      return g.id
    },
    async getGroup(gid) {
      const d = db()
      const group = d.groups.find((g) => g.id === gid)
      if (!group || !isMember(d, gid)) throw new Error('Gruppe nicht gefunden')
      const members: Member[] = d.members.filter((m) => m.group_id === gid).map((m) => ({ user_id: m.user_id, role: m.role, display_name: name(d, m.user_id) }))
      const runs = d.runs.filter((r) => r.group_id === gid).sort((a, b) => b.shop_at.localeCompare(a.shop_at)).map((r) => toRun(d, r))
      return { group: clone(group), members, runs }
    },
    async getInvite(t) {
      const d = load(); const g = d.groups.find((x) => x.invite_token === t)
      if (!g) return null
      return { group_id: g.id, name: g.name, member_count: d.members.filter((m) => m.group_id === g.id).length, already_member: isMember(d, g.id) }
    },
    async joinGroup(t) {
      const d = load(); const g = d.groups.find((x) => x.invite_token === t)
      if (!g) throw new Error('Einladung ungültig')
      if (!isMember(d, g.id)) d.members.push({ group_id: g.id, user_id: me(), role: 'member' })
      save(d); return g.id
    },
    async rotateInvite(gid) {
      const d = load(); const uid = me()
      if (!d.members.some((m) => m.group_id === gid && m.user_id === uid && m.role === 'admin')) throw new Error('Nur Admins')
      const g = d.groups.find((x) => x.id === gid)!; g.invite_token = token(); save(d); return g.invite_token
    },
    async leaveGroup(gid) {
      const d = load(); d.members = d.members.filter((m) => !(m.group_id === gid && m.user_id === me())); save(d)
    },

    async createRun(input) {
      const d = load()
      if (!isMember(d, input.group_id)) throw new Error('Kein Mitglied')
      if (new Date(input.order_deadline) > new Date(input.shop_at)) throw new Error('Bestellschluss muss vor dem Einkauf sein')
      const r = { ...input, id: id(), shopper_id: me(), status: 'open' as const, receipt_path: null, receipt_total_cents: null, created_at: now() }
      d.runs.push(r); save(d); return r.id
    },
    async getRun(rid) { const d = db(); return toRun(d, runOf(d, rid)) },
    async updateRun(rid, patch) {
      const d = load(); const r = runOf(d, rid)
      if (r.shopper_id !== me()) throw new Error('Nur der Shopper ändert die Runde')
      if (['done', 'cancelled'].includes(r.status)) throw new Error('Runde ist abgeschlossen')
      if (patch.status && patch.status !== r.status) {
        const ok: Record<string, string[]> = { open: ['shopping', 'cancelled'], shopping: ['settling', 'cancelled'], settling: ['done'] }
        if (!ok[r.status]?.includes(patch.status)) throw new Error(`Statuswechsel ${r.status} → ${patch.status} nicht erlaubt`)
      }
      Object.assign(r, patch); save(d)
    },
    async getRunStats(rid) {
      const d = db(); runOf(d, rid)
      const orders = d.orders.filter((o) => o.run_id === rid && d.items.some((i) => i.order_id === o.id))
      return { orders: orders.length, items: d.items.filter((i) => orders.some((o) => o.id === i.order_id)).length }
    },
    async getOrders(rid) {
      const d = db(); const r = runOf(d, rid); const uid = me()
      return d.orders.filter((o) => o.run_id === rid && (o.user_id === uid || r.shopper_id === uid)).map((o) => toOrder(d, o))
    },
    async ensureMyOrder(rid) {
      const d = db(); const r = runOf(d, rid); const uid = me()
      let o = d.orders.find((x) => x.run_id === rid && x.user_id === uid)
      if (!o) {
        if (r.shopper_id === uid) throw new Error('Der Shopper bestellt nicht bei sich selbst')
        if (!accepts(r)) throw new Error('Bestellschluss ist vorbei')
        o = { id: id(), run_id: rid, user_id: uid, estimate_cents: 0, prepaid_cents: 0, prepaid_status: 'none', final_cents: null, settled: false, received: false }
        d.orders.push(o); save(d)
      }
      return toOrder(d, o)
    },
    async updateOrder(oid, patch) {
      const d = load(); const o = d.orders.find((x) => x.id === oid)
      if (!o) throw new Error('Bestellung nicht gefunden')
      const r = runOf(d, o.run_id); const uid = me()
      const owner = o.user_id === uid; const shopper = r.shopper_id === uid
      if (['done', 'cancelled'].includes(r.status)) throw new Error('Runde ist abgeschlossen')
      if (patch.estimate_cents !== undefined && !(owner && r.status === 'open')) throw new Error('Schätzung nur in offener Runde')
      if (patch.prepaid_cents !== undefined && !(owner && o.prepaid_status === 'none')) throw new Error('Vorauszahlung schon gemeldet')
      if (patch.prepaid_status !== undefined) {
        const ok = (owner && o.prepaid_status === 'none' && patch.prepaid_status === 'sent')
          || (owner && o.prepaid_status === 'sent' && patch.prepaid_status === 'none')
          || (shopper && o.prepaid_status === 'sent' && ['confirmed', 'none'].includes(patch.prepaid_status))
        if (!ok) throw new Error('Vorauszahlungsstatus darf so nicht geändert werden')
      }
      if (patch.settled !== undefined && !(owner && r.status === 'settling')) throw new Error('Nur der Besteller bestätigt')
      if ((patch.final_cents !== undefined || patch.received !== undefined) && !(shopper && r.status === 'settling')) throw new Error('Nur der Shopper in der Abrechnung')
      Object.assign(o, patch); finishIfDone(d, r.id); save(d)
    },
    async addItem(oid, item) {
      const d = load(); const o = d.orders.find((x) => x.id === oid)
      if (!o || o.user_id !== me()) throw new Error('Nicht deine Bestellung')
      const r = runOf(d, o.run_id)
      if (!accepts(r)) throw new Error('Nach Bestellschluss sind Änderungen gesperrt')
      if (r.max_items_per_person && d.items.filter((i) => i.order_id === oid).length >= r.max_items_per_person) throw new Error(`Höchstens ${r.max_items_per_person} Artikel pro Person`)
      d.items.push({ ...item, id: id(), order_id: oid, status: 'open', created_at: now() }); save(d)
    },
    async updateItem(iid, patch) {
      const d = load(); const it = d.items.find((x) => x.id === iid)
      if (!it) throw new Error('Artikel nicht gefunden')
      const o = d.orders.find((x) => x.id === it.order_id)!; const r = runOf(d, o.run_id); const uid = me()
      const { status, ...content } = patch
      if (Object.keys(content).length && !(o.user_id === uid && accepts(r))) throw new Error('Nach Bestellschluss sind Änderungen gesperrt')
      if (status !== undefined && !(r.shopper_id === uid && ['shopping', 'settling'].includes(r.status))) throw new Error('Artikelstatus setzt nur der Shopper beim Einkauf')
      Object.assign(it, patch); save(d)
    },
    async deleteItem(iid) {
      const d = load(); const it = d.items.find((x) => x.id === iid)
      if (!it) return
      const o = d.orders.find((x) => x.id === it.order_id)!; const r = runOf(d, o.run_id)
      if (o.user_id !== me() || !accepts(r)) throw new Error('Nach Bestellschluss sind Änderungen gesperrt')
      d.items = d.items.filter((x) => x.id !== iid); save(d)
    },

    async getShopperPayout(rid) {
      const d = db(); const r = runOf(d, rid)
      if (!['open', 'shopping', 'settling'].includes(r.status)) return null
      return clone(d.payouts[r.shopper_id] ?? null)
    },
    async uploadReceipt(rid, file) {
      const d = load(); const r = runOf(d, rid)
      if (r.shopper_id !== me()) throw new Error('Nur der Shopper lädt den Bon hoch')
      const dataUrl = await shrinkImage(file)
      const path = `${rid}/bon-${Date.now()}.jpg`
      d.receipts = { [path]: dataUrl } // Demo: nur das letzte Foto behalten, localStorage ist klein
      save(d); return path
    },
    async receiptUrl(path) { return load().receipts[path] ?? '' },
    async notify(runId, event) { console.info('[Demo] Push wäre jetzt raus:', event, runId) },
    subscribeRun(_rid, onChange) { listeners.add(onChange); return () => listeners.delete(onChange) },
  }
}

/** Fotos verkleinern, damit sie in den localStorage passen */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url })
    const scale = Math.min(1, 900 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.7)
  } finally { URL.revokeObjectURL(url) }
}
