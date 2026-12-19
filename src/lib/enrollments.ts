import { currentLang, intlLocale } from '../i18n/locale'
import { supabase } from './supabase'

export type EnrollmentStatus = 'pending' | 'submitted' | 'approved' | 'rejected' | 'expired'
export type ReviewDecision = 'approved' | 'rejected'
export type PaymentMethod = 'cash' | 'ccp' | 'baridimob'
export type ReceiptChannel = 'whatsapp' | 'telegram' | 'upload'
export const STATUS_LABELS: Record<EnrollmentStatus, string> = {
  pending: 'En attente', submitted: 'À vérifier', approved: 'Payé', rejected: 'Rejeté', expired: 'Expiré',
}
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces', ccp: 'CCP', baridimob: 'BaridiMob',
}
export interface OrderLine {
  id: string
  bundle_id: string
  title: string
  unit_price: number
  access_days: number
}
export interface Entitlement {
  id: string
  user_id: string
  bundle_id: string
  starts_at: string
  expires_at: string | null
  revoked_at: string | null
}
export function isCurrent(e: Entitlement) {
  const now = Date.now()
  return !e.revoked_at && Date.parse(e.starts_at) <= now && (e.expires_at === null || Date.parse(e.expires_at) > now)
}
interface OrderRow {
  id: string
  ref: string
  user_id: string | null
  created_at: string
  expires_at: string
  status: EnrollmentStatus
  payment_method: PaymentMethod | null
  proof_channel: ReceiptChannel | null
  proof_path: string | null
  proof_bucket: 'receipts' | 'proofs'
  review_note: string | null
  student_name: string | null
  student_phone: string | null
  items: OrderLine[]
}
export interface Enrollment extends OrderRow {
  course_title: string
  price: number
}
const orderFields = 'id,ref,user_id,created_at,expires_at,status,payment_method,proof_channel,proof_path,proof_bucket,review_note,student_name,student_phone,items:order_items(id,bundle_id,title,unit_price,access_days)'
const accessFields = 'id,user_id,bundle_id,starts_at,expires_at,revoked_at'
function asOrder(row: OrderRow): Enrollment {
  return {
    ...row, course_title: row.items.map(i => i.title).join(' · '),
    price: row.items.reduce((sum, item) => sum + Math.round(Number(item.unit_price) * 100), 0) / 100,
  }
}
export function canAttach(order: Enrollment) {
  return order.status === 'submitted' || (order.status === 'pending' && Date.parse(order.expires_at) > Date.now())
}
export async function fetchEnrollments() {
  const { data, error } = await supabase.from('orders').select(orderFields).order('created_at')
  return { data: (data ?? []).map(asOrder), error }
}
/** Les plus anciens paiements déclarés, à vérifier en premier (tableau de bord admin). */
export async function fetchOrdersToVerify(limit = 4) {
  const { data, error, count } = await supabase.from('orders').select(orderFields, { count: 'exact' })
    .eq('status', 'submitted').order('created_at').limit(limit)
  return { data: (data ?? []).map(asOrder), count: count ?? 0, error }
}
export async function fetchMyEnrollments(userId: string) {
  const { data, error } = await supabase.from('orders').select(orderFields).eq('user_id', userId)
    .order('created_at', { ascending: false })
  return { data: (data ?? []).map(asOrder), error }
}
export async function fetchEnrollmentById(id: string) {
  const { data, error } = await supabase.from('orders').select(orderFields).eq('id', id).maybeSingle()
  return { data: data ? asOrder(data) : null, error }
}
export async function fetchCurrentEntitlements(userId?: string) {
  let query = supabase.from('entitlements').select(accessFields).is('revoked_at', null)
  if (userId) query = query.eq('user_id', userId)
  const { data, error } = await query
  return { data: ((data ?? []) as Entitlement[]).filter(isCurrent), error }
}
export async function fetchLibrary(userId: string) {
  const { data, error } = await supabase.from('entitlements')
    .select('id,user_id,bundle_id,starts_at,expires_at,revoked_at,bundle:bundles!inner(id,slug,title,faculty)')
    .eq('user_id', userId).is('revoked_at', null).order('starts_at', { ascending: false })
  type Entry = Entitlement & { bundle: { id: string; slug: string; title: string; faculty: string | null } }
  return { data: ((data ?? []) as unknown as Entry[]).filter(isCurrent), error }
}
export async function createEnrollment(bundleIds: string[], method: PaymentMethod, name: string, phone: string) {
  const { data, error } = await supabase.rpc('create_order', {
    p_bundle_ids: bundleIds, p_payment_method: method, p_student_name: name, p_student_phone: phone,
  })
  return error ? { data: null, error } : fetchEnrollmentById(data.id)
}
export async function updateEnrollmentStatus(id: string, status: ReviewDecision, note: string, days: number | null) {
  const { error } = await supabase.rpc('admin_review_order', {
    p_order_id: id, p_status: status, p_reason: note, p_duration_override: days,
  })
  return { error }
}
export async function revokeAccess(id: string, reason: string) {
  const { error } = await supabase.rpc('admin_revoke', { p_entitlement_id: id, p_reason: reason })
  return { error }
}
export async function attachProof(order: Enrollment, channel: ReceiptChannel, path: string | null = null) {
  const { data, error } = await supabase.rpc('attach_proof', {
    p_order_id: order.id, p_channel: channel, p_path: path,
  })
  if (error) return { data: null, error }
  if (order.proof_path && order.proof_bucket === 'proofs' && order.proof_path !== path) {
    await supabase.storage.from('proofs').remove([order.proof_path])
  }
  return { data: asOrder({ ...order, ...data, items: order.items }), error: null }
}
export async function uploadReceipt(order: Enrollment, userId: string, file: File) {
  const RECEIPT_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }
  const ext = RECEIPT_EXT[file.type]
  if (!ext || file.size > 5 * 1024 * 1024) return { data: null, error: { code: 'EM_CLIENT', message: 'Le reçu doit être une image JPG, PNG, WEBP ou un PDF de 5 Mo maximum.' } }
  const path = userId + '/' + order.id + '/' + crypto.randomUUID() + '.' + ext
  const { error } = await supabase.storage.from('proofs').upload(path, file, { contentType: file.type, upsert: false })
  if (error) return { data: null, error }
  const result = await attachProof(order, 'upload', path)
  if (result.error) await supabase.storage.from('proofs').remove([path])
  return result
}
export async function getReceiptUrl(order: Enrollment) {
  if (!order.proof_path) return null
  const { data } = await supabase.storage.from(order.proof_bucket).createSignedUrl(order.proof_path, 300)
  return data?.signedUrl ?? null
}
export const formatPrice = (n: number) =>
  new Intl.NumberFormat(currentLang() === 'ar' ? 'ar-DZ' : 'fr-DZ', { maximumFractionDigits: 2, numberingSystem: 'latn' }).format(n)
  + (currentLang() === 'ar' ? ' دج' : ' DA')
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), {
  day: 'numeric', month: 'short', year: 'numeric', numberingSystem: 'latn',
})
export function receiptText(channel: ReceiptChannel | null, status?: EnrollmentStatus) {
  if (channel === 'whatsapp') return 'Reçu envoyé via WhatsApp'
  if (channel === 'telegram') return 'Reçu envoyé via Telegram'
  if (channel === 'upload') return 'Reçu téléversé sur la plateforme'
  // Commandes reprises de l'ancien système : paiement déclaré, mais aucun reçu enregistré.
  if (status && status !== 'pending') return 'Aucun reçu enregistré'
  return 'En attente de reçu'
}
