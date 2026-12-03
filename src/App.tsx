import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import { Login } from './pages/Login'
import { Groups } from './pages/Groups'
import { Profile } from './pages/Profile'
import { Invite } from './pages/Invite'
import { Group } from './pages/Group'
import { NewRun } from './pages/NewRun'
import { Run } from './pages/Run'
import { Order } from './pages/Order'
import { Shop } from './pages/Shop'
import { Settle } from './pages/Settle'
import { Privacy } from './pages/Privacy'
import { Spinner } from './components/ui'

function RequireAuth({ uid, children }: { uid: string | null; children: React.ReactNode }) {
  const loc = useLocation()
  if (!uid) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return <>{children}</>
}

function LoginGate({ uid }: { uid: string | null }) {
  const [params] = useSearchParams()
  const next = params.get('next')
  if (uid) return <Navigate to={next && next.startsWith('/') ? next : '/'} replace />
  return <Login />
}

export function App() {
  const [uid, setUid] = useState<string | null | undefined>(undefined)
  const qc = useQueryClient()

  useEffect(() => {
    api.getUserId().then(setUid)
    return api.onAuthChange((id) => {
      setUid((prev) => {
        if (prev !== id) qc.clear()
        return id
      })
    })
  }, [qc])

  if (uid === undefined) return <Spinner full />

  const auth = (el: React.ReactNode) => <RequireAuth uid={uid}>{el}</RequireAuth>
  return (
    <HashRouter>
      <Routes>
        <Route path="/login" element={<LoginGate uid={uid} />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/" element={auth(<Groups />)} />
        <Route path="/profile" element={auth(<Profile />)} />
        <Route path="/invite/:token" element={auth(<Invite />)} />
        <Route path="/group/:id" element={auth(<Group />)} />
        <Route path="/group/:id/new-run" element={auth(<NewRun />)} />
        <Route path="/run/:id" element={auth(<Run />)} />
        <Route path="/run/:id/order" element={auth(<Order />)} />
        <Route path="/run/:id/shop" element={auth(<Shop />)} />
        <Route path="/run/:id/settle" element={auth(<Settle />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
