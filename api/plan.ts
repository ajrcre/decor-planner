import { BlobPreconditionFailedError, get, put } from '@vercel/blob'
import { planFolder, reply } from './_plan.js'

/** The plan document. X-Rev carries its version; a write must name the version it replaces. */
export async function GET(req: Request) {
  const folder = planFolder(req)
  if (!folder) return reply(401)
  const rev = req.headers.get('x-rev') || undefined
  const r = await get(`${folder}/plan.json`, { access: 'private', useCache: false, ifNoneMatch: rev })
  if (!r) return reply(404)
  if (r.statusCode === 304) return reply(204)
  return new Response(r.stream, {
    headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json', 'X-Rev': r.blob.etag },
  })
}

export async function PUT(req: Request) {
  const folder = planFolder(req)
  if (!folder) return reply(401)
  const body = await req.text()
  if (body.length > 1_000_000) return reply(413)
  try {
    JSON.parse(body)
  } catch {
    return reply(400)
  }
  const rev = req.headers.get('x-rev') || undefined
  try {
    const r = await put(`${folder}/plan.json`, body, {
      access: 'private',
      contentType: 'application/json',
      ...(rev ? { allowOverwrite: true, ifMatch: rev } : { allowOverwrite: false }),
    })
    return reply(200, {}, { 'X-Rev': r.etag })
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError || /already exists/i.test(String(e))) return reply(412)
    throw e
  }
}
