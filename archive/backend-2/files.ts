import { supabase } from './supabase'

export interface CourseFile {
  id: string
  course_id: string
  title: string
  storage_path: string
  size_bytes: number | null
  position: number
}

/** Fichiers d'une formation. La base ne les renvoie que si l'accès est accordé. */
export async function fetchCourseFiles(courseId: string) {
  const { data, error } = await supabase
    .from('course_files')
    .select('*')
    .eq('course_id', courseId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })
  return { data: (data ?? []) as CourseFile[], error }
}

export async function fetchCourseFile(fileId: string) {
  const { data, error } = await supabase
    .from('course_files')
    .select('*')
    .eq('id', fileId)
    .maybeSingle()
  return { data: data as CourseFile | null, error }
}

/** Lien signé de courte durée : il expire, il ne peut donc pas être partagé durablement. */
export async function getFileSignedUrl(storagePath: string, seconds = 60) {
  const { data, error } = await supabase.storage
    .from('course-files')
    .createSignedUrl(storagePath, seconds)
  return { url: data?.signedUrl ?? null, error }
}

export const formatFileSize = (bytes: number | null) => {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`
}
