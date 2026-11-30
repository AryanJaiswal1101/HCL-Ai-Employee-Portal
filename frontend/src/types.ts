export type Role = 'admin' | 'hr' | 'employee'

export interface User {
  id: number
  employee_id: string | null
  name: string
  email: string
  role: Role
  department: string
  job_title: string
  location: string
  joining_date: string | null
  is_active: boolean
}

export interface Health {
  status: string
  ai_configured: boolean
  ai_provider: string | null
  ai_model: string | null
  demo_mode: boolean
}

export interface Dashboard {
  employees: number
  documents: number
  my_acknowledged: number
  my_pending: number
  departments: { department: string; count: number }[]
}

export interface PolicyItem {
  id: number
  title: string
  filename: string
  version: number
  version_count: number
  created_at: string
  acknowledged: boolean
}

export interface Source {
  title: string
  section: string
  version: number
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  sources?: Source[]
  provider?: string | null
  fallback?: boolean
}

export interface AuditRow {
  id: number
  user: string
  action: string
  details: string
  created_at: string
}

export interface LeaveRequest {
  id: number
  user_id: number
  employee_name: string
  employee_email: string
  department: string
  leave_type: string
  start_date: string
  end_date: string
  days: number
  reason: string
  status: 'pending' | 'approved' | 'rejected'
  decision_note: string
  reviewed_by: string | null
  created_at: string
  reviewed_at: string | null
}
