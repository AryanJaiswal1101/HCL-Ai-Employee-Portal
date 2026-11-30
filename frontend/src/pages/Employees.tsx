import { Pencil, Plus, UserCheck, UserX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api'
import Modal from '../components/Modal'
import { useToast } from '../components/Toast'
import type { Role, User } from '../types'

export default function Employees({ user }: { user: User }) {
  const toast = useToast()
  const staff = user.role !== 'employee'
  const [rows, setRows] = useState<User[]>([])
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    api.employees(showInactive).then(setRows).catch((e) => toast(e.message, 'error')).finally(() => setLoading(false))
  }, [showInactive, toast])
  useEffect(load, [load])

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return s ? rows.filter((r) => [r.name, r.email, r.department, r.job_title, r.employee_id ?? ''].some((v) => v.toLowerCase().includes(s))) : rows
  }, [rows, search])

  async function toggleActive(u: User) {
    try {
      if (u.is_active) await api.deactivateEmployee(u.id)
      else await api.updateEmployee(u.id, { is_active: true })
      toast(u.is_active ? `${u.name} deactivated` : `${u.name} reactivated`)
      load()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Action failed', 'error')
    }
  }

  return (
    <div className="panel">
      <div className="panel-title">
        <div><h3>Employee directory</h3><p className="muted">{filtered.length} of {rows.length} records</p></div>
        <div className="toolbar">
          <input className="search" placeholder="Search name, email, department…" value={search} onChange={(e) => setSearch(e.target.value)} />
          {staff && <label className="check"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive</label>}
          {staff && <button className="btn primary" onClick={() => setEditing('new')}><Plus size={16} /> Add employee</button>}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>NAME</th><th>EMAIL</th><th>DEPARTMENT</th><th>JOB TITLE</th><th>ROLE</th><th>STATUS</th>{staff && <th />}</tr></thead>
          <tbody>
            {filtered.map((x) => (
              <tr key={x.id}>
                <td><b>{x.name}</b>{x.employee_id && <small className="sub">{x.employee_id}</small>}</td>
                <td>{x.email}</td><td>{x.department}</td><td>{x.job_title || '—'}</td>
                <td className="cap">{x.role}</td>
                <td><span className={x.is_active ? 'tag ok' : 'tag off'}>{x.is_active ? 'Active' : 'Inactive'}</span></td>
                {staff && (
                  <td className="row-actions">
                    <button className="icon-btn dark" title="Edit" onClick={() => setEditing(x)}><Pencil size={15} /></button>
                    {user.role === 'admin' && x.id !== user.id && (
                      <button className="icon-btn dark" title={x.is_active ? 'Deactivate' : 'Reactivate'} onClick={() => toggleActive(x)}>
                        {x.is_active ? <UserX size={15} /> : <UserCheck size={15} />}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {!loading && filtered.length === 0 && <tr><td colSpan={7} className="muted center">No employees found.</td></tr>}
          </tbody>
        </table>
      </div>
      {editing && <EmployeeForm actor={user} target={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}

function EmployeeForm({ actor, target, onClose, onSaved }: { actor: User; target: User | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    name: target?.name ?? '', email: target?.email ?? '', password: '',
    role: (target?.role ?? 'employee') as Role, department: target?.department ?? 'General',
    job_title: target?.job_title ?? '', location: target?.location ?? '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const locked = target?.id === actor.id // staff cannot change their own role here

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const body: Record<string, unknown> = { ...f }
      if (!f.password) delete body.password
      if (target) await api.updateEmployee(target.id, body)
      else await api.createEmployee(body)
      toast(target ? 'Employee updated' : 'Employee created')
      onSaved()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Save failed', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={target ? `Edit ${target.name}` : 'Add employee'} onClose={onClose} wide>
      <form onSubmit={submit} className="form grid2">
        <label>Full name<input required value={f.name} onChange={set('name')} /></label>
        <label>Email<input required type="email" value={f.email} onChange={set('email')} /></label>
        <label>Department<input required value={f.department} onChange={set('department')} /></label>
        <label>Job title<input value={f.job_title} onChange={set('job_title')} /></label>
        <label>Location<input value={f.location} onChange={set('location')} /></label>
        <label>Role
          <select value={f.role} onChange={set('role')} disabled={locked}>
            <option value="employee">Employee</option><option value="hr">HR</option>
            {actor.role === 'admin' && <option value="admin">Admin</option>}
          </select>
        </label>
        <label className="span2">{target ? 'New password (leave blank to keep current)' : 'Temporary password (min 8 characters)'}
          <input type="password" minLength={8} required={!target} autoComplete="new-password" value={f.password} onChange={set('password')} />
        </label>
        <div className="actions span2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  )
}
