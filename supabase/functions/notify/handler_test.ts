import { handleNotify } from './handler.ts'

Deno.test('mail delivery authenticates its worker and retries the same queued message idempotently', async () => {
  const names = ['NOTIFY_WORKER_SECRET', 'RESEND_API_KEY', 'NOTIFY_FROM', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
  const previous = names.map(name => Deno.env.get(name))
  const realFetch = globalThis.fetch
  const sends: string[] = []
  const outcomes: string[] = []
  try {
    for (const name of names) Deno.env.set(name, 'test-only')
    Deno.env.set('SUPABASE_URL', 'http://internal.invalid')
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init)
      if (req.url.endsWith('claim_notification_emails')) {
        return Response.json([{ id: 'job-1', lease: 'lease-1', event: 'approved', order_ref: 'EM-1', recipient: 'owner@example.invalid' }])
      }
      if (req.url === 'https://api.resend.com/emails') {
        const body = await req.json()
        if (body.to.length !== 1 || body.to[0] !== 'owner@example.invalid') throw new Error('Unexpected address')
        if (!body.text.includes('EM-1')) throw new Error('Missing reference')
        sends.push(req.headers.get('Idempotency-Key') ?? '')
        return Response.json({}, { status: sends.length === 1 ? 429 : 200 })
      }
      if (!req.url.endsWith('finish_notification_email')) throw new Error('Unexpected request')
      outcomes.push((await req.json()).p_outcome)
      return Response.json(true)
    }
    const url = 'https://example.invalid/functions/v1/notify'
    if ((await handleNotify(new Request(url, { method: 'POST' }))).status !== 401) throw new Error('Worker must authenticate')
    for (let i = 0; i < 2; i++) {
      const response = await handleNotify(new Request(url, { method: 'POST', headers: { 'X-EliteMed-Worker': 'test-only' },
        body: JSON.stringify({ to: 'ignored@example.invalid' }) }))
      if (response.status !== 200) throw new Error('Worker failed to process queue')
    }
    if (outcomes.join(',') !== 'retry,sent' || sends.join(',') !== 'elitemed-order-job-1,elitemed-order-job-1') {
      throw new Error('Expected a retry followed by acknowledgement using the same provider key')
    }
  } finally {
    globalThis.fetch = realFetch
    names.forEach((name, i) => previous[i] === undefined ? Deno.env.delete(name) : Deno.env.set(name, previous[i]!))
  }
})
