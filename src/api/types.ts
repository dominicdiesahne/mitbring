export type RunStatus = 'open' | 'shopping' | 'settling' | 'done' | 'cancelled'
export type PaymentMode = 'prepay' | 'postpay' | 'both'
export type PrepaidStatus = 'none' | 'sent' | 'confirmed'
export type ItemStatus = 'open' | 'bought' | 'unavailable' | 'substituted'
export type SubstituteRule = 'similar' | 'skip' | 'ask'
export type NotifyEvent = 'run_created' | 'shopping' | 'unavailable' | 'settling' | 'done' | 'cancelled' | 'prepaid_sent'

export interface Profile { id: string; display_name: string }
export interface Payout { iban: string; account_holder: string }

export interface Group { id: string; name: string; invite_token: string; created_by: string | null }
export interface Member { user_id: string; role: 'admin' | 'member'; display_name: string }

export interface Run {
  id: string
  group_id: string
  group_name?: string
  shopper_id: string
  shopper_name: string
  store: string
  shop_at: string
  order_deadline: string
  payment_mode: PaymentMode
  max_items_per_person: number | null
  note: string | null
  status: RunStatus
  receipt_path: string | null
  receipt_total_cents: number | null
  created_at: string
}

export interface Item {
  id: string
  order_id: string
  text: string
  quantity: number
  note: string | null
  substitute: SubstituteRule
  category: string | null
  status: ItemStatus
  created_at: string
}

export interface Order {
  id: string
  run_id: string
  user_id: string
  user_name: string
  estimate_cents: number
  prepaid_cents: number
  prepaid_status: PrepaidStatus
  final_cents: number | null
  settled: boolean
  received: boolean
  items: Item[]
}

export interface NewRun {
  group_id: string
  store: string
  shop_at: string
  order_deadline: string
  payment_mode: PaymentMode
  max_items_per_person: number | null
  note: string | null
}

export type NewItem = Pick<Item, 'text' | 'quantity' | 'note' | 'substitute' | 'category'>
export type OrderPatch = Partial<Pick<Order, 'estimate_cents' | 'prepaid_cents' | 'prepaid_status' | 'final_cents' | 'settled' | 'received'>>
export type RunPatch = Partial<Pick<Run, 'status' | 'receipt_path' | 'receipt_total_cents' | 'note'>>

export interface Invite { group_id: string; name: string; member_count: number; already_member: boolean }

export interface Backend {
  mode: 'supabase' | 'demo'
  getUserId(): Promise<string | null>
  onAuthChange(cb: (uid: string | null) => void): () => void
  sendCode(email: string): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  signOut(): Promise<void>

  getMyProfile(): Promise<Profile>
  updateMyProfile(name: string): Promise<void>
  getMyPayout(): Promise<Payout | null>
  setMyPayout(p: Payout | null): Promise<void>
  deleteAccount(): Promise<void>
  savePushSubscription(sub: PushSubscriptionJSON | null): Promise<void>
  vapidPublicKey(): Promise<string | null>

  listGroups(): Promise<(Group & { open_runs: Run[] })[]>
  createGroup(name: string): Promise<string>
  getGroup(id: string): Promise<{ group: Group; members: Member[]; runs: Run[] }>
  getInvite(token: string): Promise<Invite | null>
  joinGroup(token: string): Promise<string>
  rotateInvite(groupId: string): Promise<string>
  leaveGroup(groupId: string): Promise<void>

  createRun(input: NewRun): Promise<string>
  getRun(id: string): Promise<Run>
  updateRun(id: string, patch: RunPatch): Promise<void>
  getRunStats(id: string): Promise<{ orders: number; items: number }>
  getOrders(runId: string): Promise<Order[]>
  ensureMyOrder(runId: string): Promise<Order>
  updateOrder(id: string, patch: OrderPatch): Promise<void>
  addItem(orderId: string, item: NewItem): Promise<void>
  updateItem(id: string, patch: Partial<NewItem> & { status?: ItemStatus }): Promise<void>
  deleteItem(id: string): Promise<void>

  getShopperPayout(runId: string): Promise<Payout | null>
  uploadReceipt(runId: string, file: File): Promise<string>
  receiptUrl(path: string): Promise<string>
  notify(runId: string, event: NotifyEvent, itemId?: string): Promise<void>
  subscribeRun(runId: string, onChange: () => void): () => void
}
