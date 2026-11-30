import { CalendarDays, Check, Clock, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api'
import { useToast } from '../components/Toast'
import type { LeaveRequest, User } from '../types'

export default function Leaves({ user }: { user: User }) {
  const toast = useToast()
  const staff = user.role !== 'employee'
  const [rows, setRows] = useState<LeaveRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [filter, setFilter] = useState('')
  const [form, setForm] = useState({ leave_type: 'casual', start_date: '', end_date: '', reason: '' })
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<Record<number, string>>({})

  const load = useCallback(() => {
    setLoading(true)
    api.leaves(filter).then(setRows).catch((e) => toast(e.message, 'error')).finally(() => setLoading(false))
  }, [filter, toast])
  useEffect(load, [load])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.createLeave(form)
      toast('Leave request submitted')
      setShowForm(false)
      setForm({ leave_type: 'casual', start_date: '', end_date: '', reason: '' })
      load()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not submit request', 'error') }
    finally { setBusy(false) }
  }

  async function decide(id: number, status: 'approved' | 'rejected') {
    try {
      await api.decideLeave(id, status, notes[id] || '')
      toast(`Request ${status}`)
      load()
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not update request', 'error') }
  }

  const pending = rows.filter((r) => r.status === 'pending').length
  const approved = rows.filter((r) => r.status === 'approved').length
  const rejected = rows.filter((r) => r.status === 'rejected').length

  return <div className="leave-page">
    <div className="welcome leave-welcome"><div><p className="eyebrow">EMPLOYEE EXPERIENCE</p><h1>Leave Management</h1><p>{staff ? 'Review and manage employee leave requests.' : 'Apply for leave and track your requests.'}</p></div><CalendarDays size={48} /></div>
    <div className="stats">
      <div className="stat"><div className="stat-icon"><Clock /></div><p>Pending</p><strong>{pending}</strong></div>
      <div className="stat"><div className="stat-icon"><Check /></div><p>Approved</p><strong>{approved}</strong></div>
      <div className="stat"><div className="stat-icon"><X /></div><p>Rejected</p><strong>{rejected}</strong></div>
    </div>
    <div className="panel">
      <div className="panel-title"><div><h3>{staff ? 'Employee leave requests' : 'My leave requests'}</h3><p className="muted">{staff ? 'HR/Admin can review all requests' : 'Only you can see your requests'}</p></div>
        <div className="toolbar"><select value={filter} onChange={e => setFilter(e.target.value)}><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
          {!staff && <button className="btn primary" onClick={() => setShowForm(true)}><Plus size={16}/> Apply for leave</button>}</div></div>
      {loading ? <p className="muted">Loading requests…</p> : <div className="table-wrap"><table><thead><tr>{staff && <th>EMPLOYEE</th>}<th>TYPE</th><th>DATES</th><th>DAYS</th><th>REASON</th><th>STATUS</th>{staff && <th>REVIEW</th>}</tr></thead><tbody>
        {rows.map(r => <tr key={r.id}>{staff && <td><b>{r.employee_name}</b><small className="sub">{r.employee_email}</small></td>}<td className="cap">{r.leave_type}</td><td>{r.start_date} – {r.end_date}</td><td>{r.days}</td><td>{r.reason}{r.decision_note && <small className="sub">HR note: {r.decision_note}</small>}</td><td><span className={`tag ${r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'off' : ''}`}>{r.status}</span></td>{staff && <td>{r.status === 'pending' ? <div className="leave-review"><input placeholder="Optional comment" value={notes[r.id] || ''} onChange={e => setNotes(v => ({...v, [r.id]: e.target.value}))}/><button className="btn small primary" onClick={() => decide(r.id,'approved')}>Approve</button><button className="btn small" onClick={() => decide(r.id,'rejected')}>Reject</button></div> : <small className="muted">{r.reviewed_by || 'Reviewed'}</small>}</td>}</tr>)}
        {!rows.length && <tr><td colSpan={staff ? 7 : 5} className="muted center">No leave requests yet.</td></tr>}
      </tbody></table></div>}
    </div>
    {showForm && <div className="overlay" onMouseDown={() => setShowForm(false)}><div className="modal" onMouseDown={e => e.stopPropagation()}><div className="modal-head"><h3>Apply for leave</h3><button className="icon-btn dark" onClick={() => setShowForm(false)}>×</button></div>
      <form className="form" onSubmit={submit}><label>Leave type<select value={form.leave_type} onChange={e => setForm({...form,leave_type:e.target.value})}><option value="casual">Casual Leave</option><option value="sick">Sick Leave</option><option value="earned">Earned Leave</option><option value="unpaid">Unpaid Leave</option></select></label>
      <label>Start date<input type="date" required min={new Date().toISOString().slice(0,10)} value={form.start_date} onChange={e => setForm({...form,start_date:e.target.value})}/></label>
      <label>End date<input type="date" required min={form.start_date || new Date().toISOString().slice(0,10)} value={form.end_date} onChange={e => setForm({...form,end_date:e.target.value})}/></label>
      <label>Reason<textarea required rows={3} maxLength={1000} value={form.reason} onChange={e => setForm({...form,reason:e.target.value})}/></label>
      <div className="actions"><button type="button" className="btn" onClick={() => setShowForm(false)}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</button></div></form></div></div>}
  </div>
}
