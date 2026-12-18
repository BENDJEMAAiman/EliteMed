import { supabase } from './supabase'

export interface Profile {
  id: string
  full_name: string
  phone: string | null
  role: string
  status: string
  created_at: string
}
export interface StudentRecord {
  user_id: string
  university: string | null
  year_id: number | null
  speciality_id: number | null
}
export interface YearOption { id: number; label: string }
export interface SpecialityOption { id: number; name: string }

export async function fetchProfile(userId: string) {
  const [profile, student] = await Promise.all([
    supabase.from('profiles').select('id,full_name,phone,role,status,created_at').eq('id', userId).maybeSingle(),
    supabase.from('students').select('user_id,university,year_id,speciality_id').eq('user_id', userId).maybeSingle(),
  ])
  return {
    profile: profile.data as Profile | null,
    student: student.data as StudentRecord | null,
    error: profile.error ?? student.error,
  }
}

export async function fetchStudyOptions() {
  const [years, specialities, pairs] = await Promise.all([
    supabase.from('year').select('id,label').order('id'),
    supabase.from('speciality').select('id,name').order('id'),
    supabase.from('year_speciality').select('year_id,speciality_id'),
  ])
  return {
    years: (years.data ?? []) as YearOption[],
    specialities: (specialities.data ?? []) as SpecialityOption[],
    pairs: (pairs.data ?? []) as { year_id: number; speciality_id: number }[],
  }
}

export async function saveProfile(userId: string, fullName: string, phone: string) {
  return supabase.from('profiles').update({ full_name: fullName, phone: phone || null }).eq('id', userId)
}

export async function saveStudent(record: StudentRecord) {
  return supabase.from('students').upsert(record, { onConflict: 'user_id' })
}

export async function changePassword(password: string) {
  return supabase.auth.updateUser({ password })
}

export async function deleteMyAccount(confirmation: string) {
  const { error } = await supabase.rpc('delete_my_account', { p_confirmation: confirmation })
  if (!error) await supabase.auth.signOut({ scope: 'local' })
  return { error }
}

/** Noms des tables de référence (en anglais en base) affichés en français. */
export const SPECIALITY_FR: Record<string, string> = {
  Medicine: 'Médecine', Dentistry: 'Médecine dentaire', Pharmacy: 'Pharmacie',
}
export const yearFr = (label: string) => label.replace(/^Year (\d+)$/, (_, n: string) => n === '1' ? '1ère année' : n + 'ème année')
