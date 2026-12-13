import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'npm:pdf-lib@1.17.1'
import { handleAsset } from './handler.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

Deno.test('asset delivery verifies the grant and stamps the account ID on every PDF page', async () => {
  const asset = '81000000-0000-4000-8000-000000000001'
  const viewer = '91000000-0000-4000-8000-000000000002'
  const ticket = '0'.repeat(64)
  const source = await PDFDocument.create()
  source.addPage([240, 330])
  source.addPage([640, 480]).setCropBox(50, 60, 250, 100)
  const original = await source.save()
  const realFetch = globalThis.fetch
  const names = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'PUBLIC_SUPABASE_URL']
  const previous = names.map(name => Deno.env.get(name))
  let permitted = true
  let importedAsBinary = false
  let objectReads = 0
  try {
    Deno.env.set('SUPABASE_URL', 'http://internal.invalid')
    Deno.env.set('SUPABASE_ANON_KEY', 'test-anon')
    Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'test-server')
    Deno.env.set('PUBLIC_SUPABASE_URL', 'https://example.invalid')
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init)
      const path = new URL(req.url).pathname
      if (path.endsWith('issue_asset_ticket')) {
        assert(req.headers.get('Authorization') === 'Bearer test-student', 'caller JWT must reach the database')
        return Response.json([{ ticket, expires_at: new Date(Date.now() + 60000).toISOString() }])
      }
      if (path.endsWith('open_asset_ticket')) {
        assert(req.headers.get('apikey') === 'test-server', 'only the server may open a ticket')
        return Response.json(permitted ? [{ viewer_id: viewer, asset_path: importedAsBinary ? 'lesson/archive.bin' : 'lesson/pdf.pdf',
          asset_mime: importedAsBinary ? 'application/octet-stream' : 'application/pdf', item_media: importedAsBinary ? 'other' : 'pdf' }] : [])
      }
      assert(path === '/storage/v1/object/authenticated/content/lesson/' + (importedAsBinary ? 'archive.bin' : 'pdf.pdf'),
        'expected the fixed private bucket')
      objectReads++
      if (importedAsBinary) {
        const range = req.headers.get('Range')
        assert(range === 'bytes=0-1023' || !range, 'a disguised PDF must never forward the requested partial byte range')
        return new Response((range ? original.subarray(0, 1024) : original) as BodyInit,
          { status: range ? 206 : 200, headers: { 'Content-Type': 'application/octet-stream' } })
      }
      return new Response(original as BodyInit, { headers: { 'Content-Type': 'application/pdf' } })
    }
    const base = 'https://example.invalid/functions/v1/get-asset'
    const denied = await handleAsset(new Request(base, { method: 'POST' }))
    assert(denied.status === 401, 'a user token is required')
    const issued = await handleAsset(new Request(base, { method: 'POST', headers: { Authorization: 'Bearer test-student' },
      body: JSON.stringify({ asset_id: asset }) }))
    const grant = await issued.json()
    assert(issued.status === 200 && grant.url === base + '?ticket=' + ticket && grant.expires_in <= 60,
      'response contains an expiring ticket and no original storage path')
    const response = await handleAsset(new Request(grant.url))
    assert(response.status === 200 && response.headers.get('Content-Type') === 'application/pdf', 'PDF is available')
    const result = await PDFDocument.load(await response.arrayBuffer())
    const mark = Array.from(new TextEncoder().encode('EliteMed / ' + viewer), n => n.toString(16).padStart(2, '0')).join('').toUpperCase()
    assert(result.getPageCount() === 2, 'the two pages are retained')
    for (const page of result.getPages()) {
      const contents = page.node.Contents()
      assert(contents instanceof PDFArray, 'page has content streams')
      const stamped = contents.asArray().some(ref => {
        const stream = result.context.lookup(ref)
        return stream instanceof PDFRawStream && new TextDecoder().decode(decodePDFRawStream(stream).decode()).includes(mark)
      })
      assert(stamped, 'expected this student ID in the visible page drawing commands')
    }
    importedAsBinary = true
    const renamed = await handleAsset(new Request(grant.url, { headers: { Range: 'bytes=2000-3000' } }))
    assert(renamed.status === 200 && renamed.headers.get('Content-Type') === 'application/pdf',
      'imported PDF with a generic name, MIME type and nonzero range is watermarked')
    assert((await PDFDocument.load(await renamed.arrayBuffer())).getPageCount() === 2, 'complete renamed PDF is returned')
    permitted = false
    const revoked = await handleAsset(new Request(grant.url))
    assert(revoked.status === 403 && objectReads === 3, 'a revoked ticket cannot fetch the file')
  } finally {
    globalThis.fetch = realFetch
    names.forEach((name, i) => previous[i] === undefined ? Deno.env.delete(name) : Deno.env.set(name, previous[i]!))
  }
})
