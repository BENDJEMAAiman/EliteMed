export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new HttpError(503, 'Service is not configured')
  return value
}

export function json(body: unknown, status = 200, headers?: HeadersInit) {
  const result = new Headers(headers)
  result.set('Content-Type', 'application/json; charset=utf-8')
  result.set('Cache-Control', 'private, no-store')
  return new Response(JSON.stringify(body), { status, headers: result })
}

export function failure(cause: unknown, headers?: HeadersInit) {
  const error = cause instanceof HttpError ? cause : new HttpError(502, 'Service temporarily unavailable')
  return json({ error: error.message }, error.status, headers)
}

export async function rpc<T>(name: string, params: object, userAuth?: string): Promise<T> {
  const key = env(userAuth ? 'SUPABASE_ANON_KEY' : 'SUPABASE_SERVICE_ROLE_KEY')
  const response = await fetch(new URL('/rest/v1/rpc/' + name, env('SUPABASE_URL')), {
    method: 'POST',
    headers: { apikey: key, Authorization: userAuth ?? 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) {
    if (userAuth) {
      // Policy refusals raised on purpose by the database carry a stable code the UI can explain.
      const detail = await response.json().catch(() => null) as { message?: string } | null
      if (detail?.message === 'session_limit') throw new HttpError(409, 'session_limit')
      if (detail?.message === 'rate_limited') throw new HttpError(429, 'rate_limited')
      if (response.status === 401 || response.status === 403) throw new HttpError(response.status, 'Asset unavailable')
    } else {
      await response.body?.cancel()
    }
    throw new HttpError(502, 'Database request failed')
  }
  return await response.json() as T
}
