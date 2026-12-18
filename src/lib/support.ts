import { supabase } from './supabase'

export type SupportKind = 'question' | 'technical' | 'payment' | 'refund'
export type SupportStatus = 'open' | 'answered' | 'closed'

export const SUPPORT_KINDS: Record<SupportKind, string> = {
  question: 'Question sur une formation',
  technical: 'Problème technique',
  payment: 'Paiement',
  refund: 'Demande de remboursement',
}
export const SUPPORT_STATUS: Record<SupportStatus, string> = {
  open: 'En attente', answered: 'Répondu', closed: 'Clôturé',
}

export interface SupportRequest {
  id: string
  user_id: string | null
  kind: SupportKind
  order_id: string | null
  subject: string
  message: string
  status: SupportStatus
  admin_reply: string | null
  answered_at: string | null
  created_at: string
}

const fields = 'id,user_id,kind,order_id,subject,message,status,admin_reply,answered_at,created_at'

export async function fetchSupportRequests() {
  const { data, error } = await supabase.from('support_requests').select(fields).order('created_at', { ascending: false })
  return { data: (data ?? []) as SupportRequest[], error }
}

export async function submitSupportRequest(kind: SupportKind, subject: string, message: string, orderId: string | null) {
  const { data, error } = await supabase.rpc('submit_support_request', {
    p_kind: kind, p_subject: subject, p_message: message, p_order_id: orderId,
  })
  return { data: data as SupportRequest | null, error }
}

export async function answerSupportRequest(id: string, reply: string, status: 'answered' | 'closed') {
  const { data, error } = await supabase.rpc('admin_answer_support_request', {
    p_request_id: id, p_reply: reply, p_status: status,
  })
  return { data: data as SupportRequest | null, error }
}
