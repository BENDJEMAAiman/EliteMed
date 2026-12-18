import { env, failure, HttpError, json, rpc } from '../_shared/http.ts'
import { watermarkPdf } from './watermark.ts'

const baseCors = {
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type, range',
  'Access-Control-Expose-Headers': 'content-range, accept-ranges, content-length',
  'Referrer-Policy': 'no-referrer',
}

// ALLOWED_ORIGINS (comma separated, e.g. "https://elitemed.dz,https://www.elitemed.dz")
// restricts which sites may call the function from a browser. Unset keeps "*" for local work.
function corsFor(request: Request): Record<string, string> {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map(o => o.trim()).filter(Boolean)
  if (allowed.length === 0) return { ...baseCors, 'Access-Control-Allow-Origin': '*' }
  const origin = request.headers.get('origin') ?? ''
  return { ...baseCors, 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], Vary: 'Origin' }
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

type Asset = { viewer_id: string; asset_path: string; asset_mime: string; item_media: string }
type Ticket = { ticket: string; expires_at: string }

async function issue(request: Request, cors: Record<string, string>) {
  const auth = request.headers.get('authorization')
  if (!auth || !/^Bearer [^\s]+$/i.test(auth)) throw new HttpError(401, 'Sign in required')
  const input = await request.json().catch(() => null)
  if (typeof input?.asset_id !== 'string' || !uuid.test(input.asset_id)) {
    throw new HttpError(400, 'A valid asset_id is required')
  }
  // PostgREST verifies the caller's JWT. This RPC runs with their sub and AAL claims.
  const [grant] = await rpc<Ticket[]>('issue_asset_ticket', { p_asset_id: input.asset_id }, auth)
  if (!grant) throw new HttpError(403, 'Asset unavailable')
  const url = new URL('/functions/v1/get-asset', Deno.env.get('PUBLIC_SUPABASE_URL') || env('SUPABASE_URL'))
  url.searchParams.set('ticket', grant.ticket)
  return json({
    url: url.toString(), expires_at: grant.expires_at,
    expires_in: Math.max(0, Math.min(60, Math.ceil((Date.parse(grant.expires_at) - Date.now()) / 1000))),
  }, 200, cors)
}

async function fetchObject(path: string, range: string | null) {
  const parts = path.split('/')
  if (parts.some(p => !p || p === '.' || p === '..' || p.includes('\\'))) {
    throw new HttpError(422, 'Invalid content path')
  }
  const endpoint = new URL('/storage/v1/object/authenticated/content/' + parts.map(encodeURIComponent).join('/'), env('SUPABASE_URL'))
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const headers = new Headers({ apikey: key, Authorization: 'Bearer ' + key })
  if (range) headers.set('Range', range)
  const object = await fetch(endpoint, { headers, redirect: 'error' })
  if (!object.ok || !object.body) {
    await object.body?.cancel()
    if (object.status === 416) throw new HttpError(416, 'Invalid byte range')
    throw new HttpError(object.status === 404 || object.status === 400 ? 404 : 502, 'Content unavailable')
  }
  return object
}

async function readPdf(object: Response) {
  // pdf-lib holds the document in memory. Reject oversize inputs before buffering,
  // including chunked Storage responses without a Content-Length header.
  const limit = Number(Deno.env.get('MAX_WATERMARK_PDF_BYTES') || 20 * 1024 * 1024)
  if (!Number.isSafeInteger(limit) || limit < 1) throw new HttpError(503, 'Invalid PDF size configuration')
  if (Number(object.headers.get('Content-Length')) > limit) {
    await object.body!.cancel()
    throw new HttpError(413, 'PDF exceeds the watermarking size limit')
  }
  const reader = object.body!.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > limit) {
        await reader.cancel()
        throw new HttpError(413, 'PDF exceeds the watermarking size limit')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return bytes
}

// Imports and uploads occasionally carry generic MIME types or renamed files.
// Inspect the beginning of the original even when the viewer requests a later range.
async function hasPdfHeader(path: string) {
  let sample: Response
  try {
    sample = await fetchObject(path, 'bytes=0-1023')
  } catch (error) {
    if (error instanceof HttpError && error.status === 416) return false
    throw error
  }
  const reader = sample.body!.getReader()
  const prefix = new Uint8Array(1024)
  let length = 0
  try {
    while (length < prefix.length) {
      const { done, value } = await reader.read()
      if (done) break
      const part = value.subarray(0, prefix.length - length)
      prefix.set(part, length)
      length += part.length
    }
  } finally {
    await reader.cancel()
    reader.releaseLock()
  }
  return new TextDecoder().decode(prefix.subarray(0, length)).includes('%PDF-')
}

async function deliver(request: Request, cors: Record<string, string>) {
  const token = new URL(request.url).searchParams.get('ticket') ?? ''
  if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(403, 'Invalid or expired link')
  const [asset] = await rpc<Asset[]>('open_asset_ticket', { p_ticket: token })
  if (!asset) throw new HttpError(403, 'Invalid or expired link')
  const mime = asset.asset_mime.split(';')[0].trim().toLowerCase()
  const range = request.headers.get('range')
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/i.test(range)) throw new HttpError(416, 'Invalid byte range')
  const isPdf = asset.item_media === 'pdf' || mime === 'application/pdf' ||
    /\.pdf$/i.test(asset.asset_path) || await hasPdfHeader(asset.asset_path)
  let object = await fetchObject(asset.asset_path, isPdf ? null : range)
  const headers = new Headers({
    ...cors, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  })
  const storageMime = object.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (isPdf || storageMime === 'application/pdf') {
    if (object.status === 206) {
      await object.body!.cancel()
      object = await fetchObject(asset.asset_path, null)
    }
    const bytes = await readPdf(object)
    let result: Uint8Array
    try {
      result = await watermarkPdf(bytes, asset.viewer_id)
    } catch {
      throw new HttpError(422, 'This PDF could not be watermarked')
    }
    headers.set('Content-Type', 'application/pdf')
    headers.set('Content-Disposition', 'inline; filename="EliteMed.pdf"')
    return new Response(result as BodyInit, { headers })
  }
  const safeMedia = /^(?:audio|video)\/[a-z0-9.+-]+$/.test(mime) || /^image\/(?:jpeg|png|gif|webp|avif)$/.test(mime)
  headers.set('Content-Type', safeMedia ? mime : 'application/octet-stream')
  headers.set('Content-Disposition', safeMedia ? 'inline' : 'attachment')
  for (const key of ['Content-Length', 'Accept-Ranges', 'Content-Range']) {
    const value = object.headers.get(key)
    if (value) headers.set(key, value)
  }
  return new Response(object.body, { status: object.status, headers })
}

export async function handleAsset(request: Request) {
  const cors = corsFor(request)
  try {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method === 'POST') return await issue(request, cors)
    if (request.method === 'GET') return await deliver(request, cors)
    throw new HttpError(405, 'Method not allowed')
  } catch (error) {
    return failure(error, cors)
  }
}

