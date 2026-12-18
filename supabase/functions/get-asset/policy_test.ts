import { handleAsset } from './handler.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const asset = '81000000-0000-4000-8000-000000000001'
const base = 'https://example.invalid/functions/v1/get-asset'

async function withEnv(values: Record<string, string>, refusal: { status: number; message: string }, run: () => Promise<void>) {
  const realFetch = globalThis.fetch
  const previous = Object.keys(values).map(name => [name, Deno.env.get(name)] as const)
  try {
    for (const [name, value] of Object.entries(values)) Deno.env.set(name, value)
    globalThis.fetch = () => Promise.resolve(Response.json({ code: 'P0001', message: refusal.message }, { status: refusal.status }))
    await run()
  } finally {
    globalThis.fetch = realFetch
    for (const [name, value] of previous) {
      if (value === undefined) Deno.env.delete(name)
      else Deno.env.set(name, value)
    }
  }
}

const env = { SUPABASE_URL: 'http://internal.invalid', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's' }

Deno.test('database refusals reach the browser as stable codes', async () => {
  for (const [message, status] of [['session_limit', 409], ['rate_limited', 429]] as const) {
    await withEnv(env, { status: 400, message }, async () => {
      const response = await handleAsset(new Request(base, { method: 'POST', headers: { Authorization: 'Bearer user' },
        body: JSON.stringify({ asset_id: asset }) }))
      const body = await response.json()
      assert(response.status === status && body.error === message, message + ' must map to HTTP ' + status)
    })
  }
})

Deno.test('ALLOWED_ORIGINS restricts browser callers', async () => {
  await withEnv({ ...env, ALLOWED_ORIGINS: 'https://elitemed.dz, https://www.elitemed.dz' }, { status: 403, message: 'x' }, async () => {
    const own = await handleAsset(new Request(base, { method: 'OPTIONS', headers: { Origin: 'https://www.elitemed.dz' } }))
    assert(own.headers.get('Access-Control-Allow-Origin') === 'https://www.elitemed.dz', 'a listed site is echoed')
    const other = await handleAsset(new Request(base, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }))
    assert(other.headers.get('Access-Control-Allow-Origin') === 'https://elitemed.dz', 'another site is not allowed')
  })
  await withEnv({ ...env, ALLOWED_ORIGINS: '' }, { status: 403, message: 'x' }, async () => {
    const open = await handleAsset(new Request(base, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } }))
    assert(open.headers.get('Access-Control-Allow-Origin') === '*', 'without a list, local development stays open')
  })
})
