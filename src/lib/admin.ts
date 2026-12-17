import { supabase } from './supabase'

export interface UserOverview {
  user_id: string
  email: string | null
  full_name: string | null
  phone: string | null
  created_at: string
  last_sign_in_at: string | null
  total_enrollments: number
  paid_enrollments: number
}

export interface AuditEntry {
  id: number
  created_at: string
  actor_id: string | null
  action: string
  entity: string
  entity_id: string
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  reason: string | null
}

export interface StudioStats {
  pending: number
  confirmed: number
  paid: number
  rejected: number
  revenue_total: number
  revenue_30d: number
  students: number
  new_students_7d: number
  top_courses: { course_title: string; paid: number }[]
}

export type CourseFaculty = 'medecine' | 'pharmacie' | 'medecine-dentaire'

export interface AdminCourse {
  id: string
  slug: string
  faculty: CourseFaculty | null
  faculty_name: string | null
  year_label: string | null
  title: string
  price: number
  access_days: number
  is_published: boolean
  archived_at: string | null
}

const courseFields = 'id,slug,faculty,faculty_name,year_label,title,price,access_days,is_published,archived_at'

/** Catalogue de gestion, y compris les formations masquées aux visiteurs. */
export async function fetchAdminCourses() {
  const { data, error } = await supabase
    .from('bundles')
    .select(courseFields)
    .order('faculty_name')
    .order('year_label')
    .order('title')
  return { data: (data ?? []) as AdminCourse[], error }
}

/** Met à jour les champs administrables; RLS limite l'écriture aux admins. */
export async function saveAdminCourse(course: AdminCourse) {
  const { data, error } = await supabase
    .from('bundles')
    .update({
      title: course.title.trim(),
      year_label: course.year_label?.trim() || null,
      faculty: course.faculty,
      faculty_name: course.faculty_name,
      price: course.price,
      access_days: course.access_days,
      is_published: course.is_published,
      updated_at: new Date().toISOString(),
    })
    .eq('id', course.id)
    .select(courseFields)
    .single()
  return { data: data as AdminCourse | null, error }
}

/** Compteurs du studio admin (inscriptions, chiffre d'affaires, étudiants). */
export async function fetchStudioStats() {
  const { data, error } = await supabase.rpc('admin_studio_stats')
  return { data: (data ?? null) as StudioStats | null, error }
}

/** Supervision des comptes : inscriptions et dernière connexion. */
export async function fetchUsersOverview() {
  const { data, error } = await supabase.rpc('admin_users_overview')
  return { data: (data ?? []) as UserOverview[], error }
}

/** Journal des décisions : inscriptions, catalogue, liens. */
export async function fetchAuditLog(limit = 100) {
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  return { data: (data ?? []) as AuditEntry[], error }
}

/** Noms des auteurs d'actions, pour afficher le journal. */
export async function fetchProfileNames(ids: string[]) {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (unique.length === 0) return {} as Record<string, string>

  const { data } = await supabase.from('profiles').select('id, full_name').in('id', unique)
  const map: Record<string, string> = {}
  for (const row of (data ?? []) as { id: string; full_name: string | null }[]) {
    map[row.id] = row.full_name?.trim() || 'Administrateur'
  }
  return map
}

