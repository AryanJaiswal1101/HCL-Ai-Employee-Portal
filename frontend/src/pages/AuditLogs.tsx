import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useToast } from '../components/Toast'
import type { AuditRow } from '../types'

export default function AuditLogs() {
  const toast = useToast()
  const [rows, setRows] = useState<AuditRow[]>([])
  const load = useCallback(() => { api.audit().then(setRows).catch((e) => toast(e.message, 'error')) }, [toast])
  useEffect(load, [load])

  return (
    <div className="panel">
      <div className="panel-title">
        <h3>Recent activity</h3>
        <button className="btn small" onClick={load}><RefreshCw size={14} /> Refresh</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>WHEN</th><th>USER</th><th>ACTION</th><th>DETAILS</th></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.id}><td>{new Date(x.created_at).toLocaleString()}</td><td>{x.user}</td><td><span className="tag">{x.action}</span></td><td>{x.details}</td></tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="muted center">No activity yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
