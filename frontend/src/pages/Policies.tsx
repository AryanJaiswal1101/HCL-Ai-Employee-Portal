import { Eye, FileText, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import Modal from '../components/Modal'
import { useToast } from '../components/Toast'
import type { PolicyItem, User } from '../types'

export default function Policies({ user }: { user: User }) {
  const toast = useToast()
  const [items, setItems] = useState<PolicyItem[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [viewing, setViewing] = useState<{ title: string; version: number; content: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const staff = user.role !== 'employee'

  const load = useCallback(() => {
    api.policies().then(setItems).catch((e) => toast(e.message, 'error')).finally(() => setLoading(false))
  }, [toast])
  useEffect(load, [load])

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); load() } catch (e) { toast(e instanceof ApiError ? e.message : 'Action failed', 'error') }
  }

  async function upload(file?: File) {
    if (!file) return
    setUploading(true)
    await run(async () => { const r = await api.uploadPolicy(file); return r }, 'Document uploaded')
    setUploading(false)
    if (input.current) input.current.value = ''
  }

  return (
    <div className="panel">
      <div className="panel-title">
        <div><h3>Policies &amp; handbook</h3><p className="muted">Read company documents and acknowledge policies.</p></div>
        {staff && (
          <>
            <button className="btn primary" disabled={uploading} onClick={() => input.current?.click()}><Upload size={16} /> {uploading ? 'Uploading…' : 'Upload document'}</button>
            <input ref={input} type="file" accept=".pdf,.txt,.md" hidden onChange={(e) => upload(e.target.files?.[0])} />
          </>
        )}
      </div>
      {items.map((p) => (
        <div className="policy" key={p.id}>
          <div className="file-icon"><FileText /></div>
          <div className="policy-info">
            <b>{p.title}</b>
            <small>{p.filename} · Version {p.version}{p.version_count > 1 ? ` (${p.version_count} versions)` : ''} · {new Date(p.created_at).toLocaleDateString()}</small>
          </div>
          <button className="icon-btn dark" title="Read" onClick={() => api.policy(p.id).then(setViewing).catch((e) => toast(e.message, 'error'))}><Eye size={17} /></button>
          {user.role === 'admin' && (
            <button className="icon-btn dark" title="Delete" onClick={() => confirm(`Delete "${p.title}" v${p.version}?`) && run(() => api.deletePolicy(p.id), 'Document deleted')}><Trash2 size={16} /></button>
          )}
          {p.acknowledged
            ? <span className="tag ok">Acknowledged</span>
            : <button className="btn" onClick={() => run(() => api.acknowledge(p.id), 'Thanks, acknowledged')}>Acknowledge</button>}
        </div>
      ))}
      {!loading && items.length === 0 && <p className="muted">No documents uploaded yet.</p>}
      {staff && <p className="hint">Uploading a file with the same name creates a new version. The assistant always uses the latest version.</p>}
      {viewing && (
        <Modal title={`${viewing.title} · v${viewing.version}`} onClose={() => setViewing(null)} wide>
          <pre className="doc">{viewing.content}</pre>
        </Modal>
      )}
    </div>
  )
}
