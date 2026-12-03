import { useEffect, useState } from 'react'
import { disablePush, enablePush, getPushState, isIos, type PushState } from '../lib/push'
import { Button, ErrorBox } from './ui'

export function PushToggle() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  useEffect(() => { getPushState().then(setState) }, [])

  async function run(fn: () => Promise<PushState>) {
    setBusy(true); setErr(null)
    try { setState(await fn()) } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  if (state === null) return null
  return (
    <div className="space-y-2">
      {state === 'on' && <Button variant="secondary" className="w-full" busy={busy} onClick={() => run(disablePush)}>Benachrichtigungen ausschalten</Button>}
      {state === 'off' && <Button className="w-full" busy={busy} onClick={() => run(enablePush)}>Benachrichtigungen einschalten</Button>}
      {state === 'denied' && <p className="text-sm text-stone-600">Benachrichtigungen sind im Browser blockiert. In den Website-Einstellungen wieder erlauben.</p>}
      {state === 'needs-install' && <p className="text-sm text-stone-600">Am iPhone gehen Benachrichtigungen nur, wenn Mitbring zum Home-Bildschirm hinzugefügt ist (siehe unten).</p>}
      {state === 'unsupported' && <p className="text-sm text-stone-600">Dieser Browser kann keine Benachrichtigungen{isIos() ? ' (ab iOS 16.4 als Home-Bildschirm-App)' : ''}.</p>}
      <ErrorBox error={err} />
    </div>
  )
}

export function InstallHint() {
  return (
    <details className="rounded-xl bg-stone-50 p-3 text-sm">
      <summary className="cursor-pointer font-medium text-stone-700">Zum Home-Bildschirm hinzufügen</summary>
      <div className="mt-2 space-y-2 text-stone-600">
        <p><strong>iPhone (Safari):</strong> Teilen-Symbol □↑ tippen → „Zum Home-Bildschirm“ → „Hinzufügen“. Danach Mitbring über das neue Symbol öffnen.</p>
        <p><strong>Android (Chrome):</strong> Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.</p>
      </div>
    </details>
  )
}
