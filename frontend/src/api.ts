import type { AuditRow, ChatMessage, Dashboard, Health, LeaveRequest, PolicyItem, Source, User } from './types'

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api'

let token = localStorage.getItem('token') || ''
let onUnauthorized: () => void = () => {}

export const getToken = () => token
export const setToken = (t: string) => {
  token = t
  if (t) localStorage.setItem('token', t)
  else localStorage.removeItem('token')
}
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const isRaw = init.body instanceof FormData || init.body instanceof URLSearchParams
  if (init.body && !isRaw && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  let res: Response
  try {
    res = await fetch(BASE + path, { ...init, headers })
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0)
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = await res.json()
      const d = body.detail
      if (typeof d === 'string') message = d
      else if (Array.isArray(d)) message = d.map((x: { msg?: string }) => (x.msg || '').replace(/^Value error, /, '')).join('; ')
    } catch {
      /* non-JSON error body */
    }
    if (res.status === 401 && token && path !== '/auth/login') onUnauthorized()
    throw new ApiError(message, res.status)
  }
  return res.json() as Promise<T>
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) })

export const api = {
  health: () => request<Health>('/health'),
  login: (email: string, password: string) =>
    request<{ access_token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: new URLSearchParams({ username: email, password }),
    }),
  me: () => request<User>('/auth/me'),
  changePassword: (current_password: string, new_password: string) =>
    request<{ message: string }>('/auth/change-password', json('POST', { current_password, new_password })),
  dashboard: () => request<Dashboard>('/dashboard'),
  employees: (includeInactive = false) => request<User[]>(`/employees?include_inactive=${includeInactive}`),
  createEmployee: (b: Record<string, unknown>) => request<User>('/employees', json('POST', b)),
  updateEmployee: (id: number, b: Record<string, unknown>) => request<User>(`/employees/${id}`, json('PUT', b)),
  deactivateEmployee: (id: number) => request<{ message: string }>(`/employees/${id}`, { method: 'DELETE' }),
  policies: () => request<PolicyItem[]>('/policies'),
  policy: (id: number) => request<{ id: number; title: string; version: number; content: string }>(`/policies/${id}`),
  uploadPolicy: (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return request<{ id: number; title: string; version: number }>('/policies/upload', { method: 'POST', body: fd })
  },
  acknowledge: (id: number) => request<{ message: string }>(`/policies/${id}/acknowledge`, { method: 'POST' }),
  deletePolicy: (id: number) => request<{ message: string }>(`/policies/${id}`, { method: 'DELETE' }),
  chat: (question: string, history: ChatMessage[]) =>
    request<{ answer: string; provider: string | null; model: string | null; fallback: boolean; sources: Source[] }>(
      '/assistant/chat',
      json('POST', { question, history: history.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 3900) })) }),
    ),
  audit: () => request<AuditRow[]>('/audit-logs?limit=200'),
  leaves: (status = '') => request<LeaveRequest[]>(`/leaves${status ? `?status=${status}` : ''}`),
  createLeave: (body: { leave_type: string; start_date: string; end_date: string; reason: string }) => request<LeaveRequest>('/leaves', json('POST', body)),
  decideLeave: (id: number, status: 'approved' | 'rejected', decision_note: string) => request<LeaveRequest>(`/leaves/${id}/decision`, json('PATCH', { status, decision_note })),
}
