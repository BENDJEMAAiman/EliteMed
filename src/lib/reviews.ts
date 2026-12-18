import { supabase } from './supabase'

export interface PublicReview {
  author: string
  rating: number
  comment: string
  created_at: string
  is_mine: boolean
}

export async function fetchCourseReviews(bundleId: string) {
  const { data, error } = await supabase.rpc('course_reviews', { p_bundle_id: bundleId })
  return { data: (data ?? []) as PublicReview[], error }
}

export async function fetchMyReview(bundleId: string, userId: string) {
  const { data } = await supabase.from('bundle_reviews').select('rating,comment')
    .eq('bundle_id', bundleId).eq('user_id', userId).maybeSingle()
  return data as { rating: number; comment: string } | null
}

export async function saveMyReview(bundleId: string, userId: string, rating: number, comment: string, exists: boolean) {
  if (exists) {
    return supabase.from('bundle_reviews').update({ rating, comment }).eq('bundle_id', bundleId).eq('user_id', userId)
  }
  return supabase.from('bundle_reviews').insert({ bundle_id: bundleId, rating, comment })
}

export async function deleteMyReview(bundleId: string, userId: string) {
  return supabase.from('bundle_reviews').delete().eq('bundle_id', bundleId).eq('user_id', userId)
}

export interface AdminReview {
  user_id: string
  bundle_id: string
  rating: number
  comment: string
  hidden_at: string | null
  created_at: string
  bundle: { title: string } | null
}

export async function fetchAllReviews() {
  const { data, error } = await supabase.from('bundle_reviews')
    .select('user_id,bundle_id,rating,comment,hidden_at,created_at,bundle:bundles(title)')
    .order('created_at', { ascending: false }).limit(300)
  return { data: (data ?? []) as unknown as AdminReview[], error }
}

export async function setReviewHidden(r: AdminReview, hidden: boolean) {
  return supabase.from('bundle_reviews').update({ hidden_at: hidden ? new Date().toISOString() : null })
    .eq('bundle_id', r.bundle_id).eq('user_id', r.user_id)
}

export const averageRating = (rows: { rating: number }[]) =>
  rows.length ? Math.round((rows.reduce((s, r) => s + r.rating, 0) / rows.length) * 10) / 10 : 0
