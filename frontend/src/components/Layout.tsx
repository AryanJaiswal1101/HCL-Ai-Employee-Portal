import { Activity, BarChart3, Bot, CalendarDays, FileText, KeyRound, LayoutDashboard, LogOut, Users } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { api, ApiError } from '../api'
import type { User } from '../types'
import Modal from './Modal'
import { useToast } from './Toast'

export type PageId = 'dashboard' | 'assistant' | 'employees' | 'policies' | 'audit' | 'leaves' | 'analytics'

export const PAGES: { id: PageId; label: string; icon: typeof Bot; staffOnly?: boolean }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Handbook Assistant', icon: Bot },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'leaves', label: 'Leave Management', icon: CalendarDays },
  { id: 'analytics', label: 'Workforce Analytics', icon: BarChart3, staffOnly: true },
  { id: 'policies', label: 'Policies & Handbook', icon: FileText },
  { id: 'audit', label: 'Audit Logs', icon: Activity, staffOnly: true },
]

export default function Layout({ user, page, go, logout, children }: {
  user: User; page: PageId; go: (p: PageId) => void; logout: () => void; children: ReactNode
}) {
  const [pwOpen, setPwOpen] = useState(false)
  const items = PAGES.filter((p) => !p.staffOnly || user.role !== 'employee')
  const title = PAGES.find((p) => p.id === page)?.label

  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <img className="logo sidebar-logo" src="/hcl-logo.png" alt="HCL" />
          <div><b>HCL CAPITAL</b><small>EMPLOYEE PORTAL</small></div>
        </div>
        <div className="nav-label">WORKSPACE</div>
        {items.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav ${page === id ? 'active' : ''}`} onClick={() => go(id)} title={label}>
            <Icon size={18} /><span>{label}</span>
          </button>
        ))}
        <div className="side-bottom">
          <div className="avatar">{user.name[0]}</div>
          <div className="profile"><b>{user.name}</b><small>{user.role} · {user.department}</small></div>
          <button className="icon-btn" onClick={() => setPwOpen(true)} title="Change password"><KeyRound size={16} /></button>
          <button className="icon-btn" onClick={logout} title="Sign out"><LogOut size={16} /></button>
        </div>
      </aside>
      <main>
        <header>
          <div><span className="eyebrow">HCL CAPITAL / WORKSPACE</span><h2>{title}</h2></div>
          <div className="top-user"><span className="status-dot" /> System online</div>
        </header>
        {children}
        <footer>HCL CAPITAL · INTERNAL EMPLOYEE EXPERIENCE PLATFORM <span>SECURE WORKSPACE</span></footer>
      </main>
      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  )
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.changePassword(cur, next)
      toast('Password updated')
      onClose()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not update password', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Change password" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>Current password<input type="password" required autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
        <label>New password (min 8 characters)<input type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>Update</button></div>
      </form>
    </Modal>
  )
}
