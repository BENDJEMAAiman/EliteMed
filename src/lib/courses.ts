import { supabase } from './supabase'
import type { FacultyKey } from '../data/formations'

interface BundleMetadata {
  id: string
  slug: string
  title: string
  description: string
  faculty: FacultyKey | null
  faculty_name: string | null
  year_label: string | null
  price: number
  access_days: number
}
export type CatalogFaculty = FacultyKey
export interface CatalogCourse extends BundleMetadata {
  target_faculties: string[]
  target_years: string[]
}
const bundleFields = 'id,slug,title,description,faculty,faculty_name,year_label,price,access_days'
const catalogueFields = 'id,slug,title,description,faculty,faculty_name,year_label,price,access_days,target_faculties,target_years'
function routeKey(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? 'id' : 'slug'
}
export async function fetchPublishedCourses(faculty: CatalogFaculty) {
  const { data, error } = await supabase.from('catalogue').select(catalogueFields)
    .or('faculty.eq.' + faculty + ',target_faculties.cs.{' + faculty + '}').order('title')
  return { data: (data ?? []) as CatalogCourse[], error }
}
export async function fetchPublishedCourse(reference: string) {
  const { data, error } = await supabase.from('catalogue').select(catalogueFields)
    .eq(routeKey(reference), reference).maybeSingle()
  return { data: data as CatalogCourse | null, error }
}
export async function fetchContentBundle(reference: string) {
  const { data, error } = await supabase.from('bundles').select(bundleFields)
    .eq(routeKey(reference), reference).maybeSingle()
  return { data: data as BundleMetadata | null, error }
}
export async function hasCourseAccess(bundleId: string) {
  const { data, error } = await supabase.rpc('has_bundle_access', { p_bundle_id: bundleId })
  return { allowed: data === true, error }
}
export interface Material {
  id: string
  title: string
  kind: string
  media_type: string
  assets: { id: string; item_id: string; mime_type: string }[]
}
export async function fetchCourseResources(bundleId: string) {
  const { data, error } = await supabase.from('bundle_items')
    .select('id,title,kind,media_type,assets:item_assets(id,item_id,mime_type)')
    .eq('bundle_id', bundleId).eq('is_published', true).order('position').order('id')
  return { data: (data ?? []) as Material[], error }
}
export async function getAssetLink(assetId: string) {
  const { data, error } = await supabase.functions.invoke<{ url: string }>('get-asset', { body: { asset_id: assetId } })
  return { url: data?.url, error }
}
