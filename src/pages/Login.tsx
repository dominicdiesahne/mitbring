import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { DEMO_CODE } from '../api/demo'
import { Button, Card, ErrorBox, Field, Input } from '../components/ui'

export function Login() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const demo = api.mode === 'demo'

  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null)
    try { await api.sendCode(email.trim()); setStep('code') } catch (x) { setErr(x) } finally { setBusy(false) }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null)
    try { await api.verifyCode(email.trim(), code.trim()) } catch (x) { setErr(x); setBusy(false) }
  }
  async function quick(addr: string) {
    setBusy(true); setErr(null)
    try { await api.sendCode(addr); await api.verifyCode(addr, DEMO_CODE) } catch (x) { setErr(x); setBusy(false) }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <img src="icon-192.png" alt="" className="mx-auto mb-3 h-16 w-16 rounded-2xl" />
        <h1 className="text-2xl font-bold text-stone-900">Mitbring</h1>
        <p className="mt-1 text-stone-600">Einer geht einkaufen, alle bestellen mit.</p>
      </div>
      <Card>
        {step === 'email' ? (
          <form onSubmit={send} className="space-y-4">
            <Field label="E-Mail-Adresse">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="du@beispiel.at" />
            </Field>
            <Button className="w-full" busy={busy}>Code schicken</Button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <p className="text-sm text-stone-600">Wir haben dir eine E-Mail an <strong>{email}</strong> geschickt. Gib den Code aus der Mail ein oder tippe auf den Link in der Mail (im selben Browser).</p>
            <Field label="Code" hint={demo ? `Demo-Modus: der Code ist ${DEMO_CODE}` : undefined}>
              <Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8} required autoFocus
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="text-center text-2xl tracking-[0.3em]" />
            </Field>
            <Button className="w-full" busy={busy} disabled={code.length < 6}>Anmelden</Button>
            <button type="button" className="w-full text-sm text-stone-500" onClick={() => { setStep('email'); setCode('') }}>Andere E-Mail</button>
          </form>
        )}
        <div className="mt-3"><ErrorBox error={err} /></div>
      </Card>
      {demo && (
        <Card className="border-dashed bg-amber-50">
          <p className="text-sm text-amber-900"><strong>Demo-Modus:</strong> Daten bleiben nur in diesem Browser. Zum Testen als andere Person anmelden:</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => quick('anna@demo.local')}>Anna (Shopperin)</Button>
            <Button variant="secondary" disabled={busy} onClick={() => quick('max@demo.local')}>Max (Besteller)</Button>
          </div>
        </Card>
      )}
      <p className="text-center text-xs text-stone-500"><Link to="/privacy" className="underline">Datenschutz</Link></p>
    </div>
  )
}
