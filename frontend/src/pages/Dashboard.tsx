import { Bot, FileText, ShieldCheck, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../api'
import type { PageId } from '../components/Layout'
import type { Dashboard as Data, Health, User } from '../types'

export default function Dashboard({ user, go }: { user: User; go: (p: PageId) => void }) {
  const [data, setData] = useState<Data | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.dashboard().then(setData).catch((e) => setError(e.message))
    api.health().then(setHealth).catch(() => {})
  }, [])

  return (
    <>
      <div className="welcome">
        <div>
          <p className="eyebrow">EMPLOYEE EXPERIENCE</p>
          <h1>Welcome back, {user.name.split(' ')[0]}.</h1>
          <p>Your workplace information, all in one place.</p>
        </div>
        <ShieldCheck size={52} />
      </div>
      {error && <p className="error">{error}</p>}
      {data && data.my_pending > 0 && (
        <div className="banner" onClick={() => go('policies')}>
          You have <b>{data.my_pending}</b> document{data.my_pending > 1 ? 's' : ''} waiting for your acknowledgement →
        </div>
      )}
      <div className="stats">
        <Stat title="Active employees" value={data?.employees} icon={<Users />} />
        <Stat title="Handbook documents" value={data?.documents} icon={<FileText />} />
        <Stat title="My acknowledgements" value={data?.my_acknowledged} icon={<ShieldCheck />} />
      </div>
      <div className="panel">
        <h3>Department overview</h3>
        <div className="departments">
          {(data?.departments ?? []).map((d) => (
            <div className="dept" key={d.department}><span>{d.department}</span><b>{d.count}</b></div>
          ))}
        </div>
      </div>
      <div className="panel quick">
        <h3>Quick actions</h3>
        <button className="btn" onClick={() => go('assistant')}><Bot size={16} /> Ask the handbook assistant</button>
        <button className="btn" onClick={() => go('policies')}><FileText size={16} /> View company policies</button>
        {health && (
          <span className={`pill ${health.ai_configured ? 'ok' : 'warn'}`}>
            {health.ai_configured ? `AI: ${health.ai_provider} · ${health.ai_model}` : 'AI key not configured'}
          </span>
        )}
      </div>
    </>
  )
}

function Stat({ title, value, icon }: { title: string; value?: number; icon: React.ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-icon">{icon}</div>
      <p>{title}</p>
      <strong>{value ?? '—'}</strong>
    </div>
  )
}
