import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { RunStatus } from '../api'

export function Page({ title, back, action, children }: { title: string; back?: string | true; action?: ReactNode; children: ReactNode }) {
  const nav = useNavigate()
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-stone-50">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-stone-200 bg-white/95 px-3 py-3 backdrop-blur" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        {back && (
          <button aria-label="Zurück" onClick={() => (back === true ? nav(-1) : nav(back))} className="-ml-1 rounded-full p-2 text-stone-600 hover:bg-stone-100">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12.5 4 6.5 10l6 6" /></svg>
          </button>
        )}
        <h1 className="flex-1 truncate text-lg font-semibold text-stone-900">{title}</h1>
        {action}
      </header>
      <main className="space-y-4 p-4 pb-24">{children}</main>
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-stone-200 bg-white p-4 shadow-sm ${className}`}>{children}</section>
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 disabled:bg-stone-300',
  secondary: 'bg-white text-stone-800 border border-stone-300 hover:bg-stone-50 disabled:text-stone-400',
  danger: 'bg-white text-red-700 border border-red-300 hover:bg-red-50',
  ghost: 'text-brand-700 hover:bg-brand-50',
}
export function Button({ variant = 'primary', busy, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button {...rest} disabled={rest.disabled || busy} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-medium transition-colors ${variants[variant]} ${className}`}>
      {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  )
}
export function LinkButton({ to, variant = 'primary', className = '', children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return <Link to={to} className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 font-medium ${variants[variant]} ${className}`}>{children}</Link>
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-sm text-red-700">{error}</span> : hint ? <span className="mt-1 block text-xs text-stone-500">{hint}</span> : null}
    </label>
  )
}
const inputCls = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-stone-900 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100 disabled:bg-stone-100'
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${inputCls} ${p.className ?? ''}`} />

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null
  const msg = error instanceof Error ? error.message : String(error)
  return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{msg}</div>
}

export function Spinner({ full }: { full?: boolean }) {
  const s = <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" />
  return full ? <div className="flex min-h-dvh items-center justify-center">{s}</div> : <div className="flex justify-center py-8">{s}</div>
}

export const STATUS_LABEL: Record<RunStatus, string> = {
  open: 'Bestellen offen',
  shopping: 'Wird eingekauft',
  settling: 'Abrechnung',
  done: 'Erledigt',
  cancelled: 'Abgesagt',
}
const statusCls: Record<RunStatus, string> = {
  open: 'bg-brand-100 text-brand-800',
  shopping: 'bg-amber-100 text-amber-800',
  settling: 'bg-sky-100 text-sky-800',
  done: 'bg-stone-100 text-stone-600',
  cancelled: 'bg-red-100 text-red-700',
}
export function StatusBadge({ status }: { status: RunStatus }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${statusCls[status]}`}>{STATUS_LABEL[status]}</span>
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t) }, [intervalMs])
  return now
}

export function Countdown({ to }: { to: string }) {
  const now = useNow()
  const ms = new Date(to).getTime() - now
  if (ms <= 0) return <span>abgelaufen</span>
  const h = Math.floor(ms / 3600e3), m = Math.floor((ms % 3600e3) / 60e3), s = Math.floor((ms % 60e3) / 1000)
  return <span className="tabular-nums">{h > 0 ? `${h} h ${m} min` : `${m}:${String(s).padStart(2, '0')} min`}</span>
}

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
export function fmtWhen(iso: string) {
  const d = new Date(iso), today = new Date()
  const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1)
  const day = d.toDateString() === today.toDateString() ? 'heute'
    : d.toDateString() === tomorrow.toDateString() ? 'morgen'
    : d.toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' })
  return `${day}, ${fmtTime(iso)}`
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(value) } catch {
      const t = document.createElement('textarea'); t.value = value; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove()
    }
    setDone(true); setTimeout(() => setDone(false), 1500)
  }
  return <Button type="button" variant="secondary" className="w-full text-sm" onClick={copy}>{done ? 'Kopiert ✓' : label}</Button>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-stone-500">{children}</p>
}
