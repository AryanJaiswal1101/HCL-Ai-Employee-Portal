import { useEffect, useMemo, useState } from 'react'
import { Activity, CalendarDays, Users, Building2, RefreshCw } from 'lucide-react'
import { api } from '../api'
import type { LeaveRequest, User } from '../types'

export default function Analytics() {
  const [employees, setEmployees] = useState<User[]>([])
  const [leaves, setLeaves] = useState<LeaveRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true); setError('')
    try {
      const [people, requests] = await Promise.all([api.employees(), api.leaves()])
      setEmployees(people.filter((p) => p.is_active))
      setLeaves(requests)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load workforce analytics') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  const departments = useMemo(() => {
    const counts = new Map<string, number>()
    employees.forEach((e) => counts.set(e.department || 'Other', (counts.get(e.department || 'Other') || 0) + 1))
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [employees])
  const maxDept = Math.max(1, ...departments.map((d) => d[1]))
  const pending = leaves.filter((l) => l.status === 'pending').length
  const approved = leaves.filter((l) => l.status === 'approved').length
  const rejected = leaves.filter((l) => l.status === 'rejected').length
  const approvalRate = approved + rejected ? Math.round(approved / (approved + rejected) * 100) : 0
  const leaveTypes = ['casual', 'sick', 'earned', 'unpaid'].map((type) => ({ type, count: leaves.filter((l) => l.leave_type === type).length }))

  return <div className="analytics-page">
    <div className="welcome analytics-welcome">
      <div><p className="eyebrow">WORKFORCE INSIGHTS</p><h1>Workforce Analytics</h1><p>Simple operational summaries from employee and leave records.</p></div>
      <Activity size={48} />
    </div>
    <div className="analytics-toolbar"><span className="muted">Updated when this page is refreshed</span><button className="btn" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/> Refresh data</button></div>
    {error && <p className="error">{error}</p>}
    {loading ? <div className="panel">Loading workforce data…</div> : <>
      <div className="stats analytics-stats">
        <Metric title="Active employees" value={employees.length} icon={<Users/>}/>
        <Metric title="Departments" value={departments.length} icon={<Building2/>}/>
        <Metric title="Total leave requests" value={leaves.length} icon={<CalendarDays/>}/>
        <Metric title="Pending review" value={pending} icon={<Activity/>}/>
      </div>
      <div className="analytics-grid">
        <section className="panel">
          <div className="panel-title"><div><h3>Employees by department</h3><p className="muted">Active employee distribution</p></div></div>
          {departments.length ? <div className="analytics-bars">{departments.map(([name, count]) => <div className="analytics-bar-row" key={name}><div className="analytics-bar-label"><span>{name}</span><b>{count}</b></div><div className="analytics-track"><div className="analytics-fill" style={{ width: (count / maxDept * 100) + '%' }}/></div></div>)}</div> : <p className="muted">No employee data available.</p>}
        </section>
        <section className="panel">
          <div className="panel-title"><div><h3>Leave request overview</h3><p className="muted">Current recorded request statuses</p></div></div>
          <div className="analytics-statuses">
            <div><span className="status-mark pending"/><span>Pending</span><b>{pending}</b></div>
            <div><span className="status-mark approved"/><span>Approved</span><b>{approved}</b></div>
            <div><span className="status-mark rejected"/><span>Rejected</span><b>{rejected}</b></div>
          </div>
          <div className="analytics-rate"><span>Approval rate of reviewed requests</span><strong>{approvalRate}%</strong></div>
          <div className="analytics-track"><div className="analytics-fill" style={{width: approvalRate + '%'}}/></div>
        </section>
      </div>
      <section className="panel">
        <div className="panel-title"><div><h3>Leave types</h3><p className="muted">Requests grouped by leave category</p></div></div>
        <div className="analytics-type-grid">{leaveTypes.map((item) => <div className="analytics-type" key={item.type}><span>{item.type}</span><b>{item.count}</b></div>)}</div>
      </section>
      <p className="hint">Demo analytics use the portal's sample employee and leave records. This page does not score or rank individual employees.</p>
    </>}
  </div>
}

function Metric({ title, value, icon }: { title: string; value: number; icon: React.ReactNode }) {
  return <div className="stat"><div className="stat-icon">{icon}</div><p>{title}</p><strong>{value}</strong></div>
}
