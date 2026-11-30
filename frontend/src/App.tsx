import { useCallback, useEffect, useState } from 'react'
import { api, getToken, setToken, setUnauthorizedHandler } from './api'
import Layout, { PAGES, type PageId } from './components/Layout'
import Login from './components/Login'
import AuditLogs from './pages/AuditLogs'
import Assistant from './pages/Assistant'
import Dashboard from './pages/Dashboard'
import Employees from './pages/Employees'
import Policies from './pages/Policies'
import Leaves from './pages/Leaves'
import Analytics from './pages/Analytics'
import type { User } from './types'

const pageFromHash = (): PageId => {
  const h = window.location.hash.replace('#', '') as PageId
  return PAGES.some((p) => p.id === h) ? h : 'dashboard'
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [booting, setBooting] = useState(!!getToken())
  const [page, setPage] = useState<PageId>(pageFromHash)

  const logout = useCallback(() => {
    setToken('')
    setUser(null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
    if (getToken()) {
      api.me().then(setUser).catch(logout).finally(() => setBooting(false))
    }
  }, [logout])

  useEffect(() => {
    const onHash = () => setPage(pageFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (p: PageId) => {
    window.location.hash = p
    setPage(p)
  }

  if (booting) return <div className="boot">Loading…</div>
  if (!user) return <Login onLogin={(u) => setUser(u)} />

  const staff = user.role !== 'employee'
  const current: PageId = (page === 'audit' || page === 'analytics') && !staff ? 'dashboard' : page

  return (
    <Layout user={user} page={current} go={go} logout={logout}>
      {current === 'dashboard' && <Dashboard user={user} go={go} />}
      {current === 'assistant' && <Assistant />}
      {current === 'employees' && <Employees user={user} />}
      {current === 'policies' && <Policies user={user} />}
      {current === 'audit' && <AuditLogs />}
      {current === 'leaves' && <Leaves user={user} />}
      {current === 'analytics' && <Analytics />}
    </Layout>
  )
}
