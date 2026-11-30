import { useEffect, useState, type FormEvent } from 'react'
import { api, setToken } from '../api'
import type { User } from '../types'

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [demo, setDemo] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // Only pre-fill the well-known demo login while the server is still using the default admin password.
    api.health().then((h) => {
      if (h.demo_mode) {
        setDemo(true)
        setEmail('admin@hclcapital.local')
        setPassword('Admin@123')
      }
    }).catch(() => setError('Cannot reach the server. Is the backend running?'))
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const r = await api.login(email.trim(), password)
      setToken(r.access_token)
      onLogin(r.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <img className="logo login-logo" src="/hcl-logo.png" alt="HCL" />
        <p className="eyebrow">HCL CAPITAL · PEOPLE &amp; CULTURE</p>
        <h1>Employee Portal</h1>
        <p className="muted">Sign in to access your handbook and AI assistant.</p>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {demo && <p className="hint center">Demo mode: admin@hclcapital.local · Admin@123<br />Set ADMIN_PASSWORD on the server to turn this off.</p>}
      </form>
    </div>
  )
}
