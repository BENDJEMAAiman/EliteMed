import { env, failure, HttpError, json, rpc } from '../_shared/http.ts'

const copy = {
  pending: ['Commande enregistrée', 'Votre commande a été enregistrée.'],
  submitted: ['Justificatif reçu', 'Votre demande de paiement est en cours de vérification.'],
  approved: ['Paiement approuvé', 'Votre paiement a été approuvé. Vos ressources sont disponibles dans votre espace EliteMed.'],
  rejected: ['Paiement refusé', 'Votre paiement a été refusé. Consultez votre commande pour en connaître le motif.'],
  expired: ['Commande expirée', 'Le délai de paiement de votre commande a expiré.'],
} as const
type Job = { id: string; lease: string; recipient: string; event: keyof typeof copy; order_ref: string }
type Delivery = { outcome: 'sent' | 'retry' | 'failed'; error: string | null }

async function verifyWorker(supplied: string) {
  const secret = env('NOTIFY_WORKER_SECRET')
  if (!supplied || supplied.length > 512) return false
  const encoder = new TextEncoder()
  const algorithm = { name: 'HMAC', hash: 'SHA-256' }
  const expected = await crypto.subtle.importKey('raw', encoder.encode(secret), algorithm, false, ['verify'])
  const candidate = await crypto.subtle.importKey('raw', encoder.encode(supplied), algorithm, false, ['sign'])
  const challenge = encoder.encode('EliteMed notify worker')
  const signature = await crypto.subtle.sign('HMAC', candidate, challenge)
  return await crypto.subtle.verify('HMAC', expected, signature, challenge)
}

async function send(job: Job, apiKey: string, sender: string): Promise<Delivery> {
  const [subject, message] = copy[job.event]
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'elitemed-order-' + job.id,
      },
      body: JSON.stringify({
        from: sender, to: [job.recipient], subject: 'EliteMed — ' + subject,
        text: message + '\n\nRéférence de commande : ' + job.order_ref,
      }),
      redirect: 'error', signal: AbortSignal.timeout(10000),
    })
    await response.body?.cancel()
    if (response.ok) return { outcome: 'sent', error: null }
    const retry = response.status >= 500 || [401, 403, 408, 409, 429].includes(response.status)
    return { outcome: retry ? 'retry' : 'failed', error: 'email_http_' + response.status }
  } catch {
    return { outcome: 'retry', error: 'email_transport' }
  }
}

export async function handleNotify(request: Request) {
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed')
    if (!await verifyWorker(request.headers.get('X-EliteMed-Worker') ?? '')) {
      throw new HttpError(401, 'Worker authentication required')
    }
    const apiKey = env('RESEND_API_KEY')
    const sender = env('NOTIFY_FROM')
    const jobs = await rpc<Job[]>('claim_notification_emails', {})
    const totals = { sent: 0, retry: 0, failed: 0 }
    for (const job of jobs) {
      const result = await send(job, apiKey, sender)
      const recorded = await rpc<boolean>('finish_notification_email', {
        p_id: job.id, p_lease: job.lease, p_outcome: result.outcome, p_error: result.error,
      })
      if (!recorded) throw new HttpError(503, 'Delivery lease expired')
      totals[result.outcome]++
    }
    return json(totals)
  } catch (error) {
    return failure(error)
  }
}
