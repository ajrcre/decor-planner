import { del, get, put } from '@vercel/blob'
import { planFolder, reply } from './_plan.js'

/** Photos and packed objects. A name's content never changes; an edit gets a new name. */
function target(req: Request) {
  const folder = planFolder(req)
  const name = new URL(req.url, 'http://localhost').searchParams.get('name') ?? ''
  if (!folder) return { error: reply(401) }
  if (!/^[\w-]{1,80}$/.test(name)) return { error: reply(400) }
  return { path: `${folder}/files/${name}` }
}

export async function GET(req: Request) {
  const { path, error } = target(req)
  if (!path) return error
  const r = await get(path, { access: 'private' })
  if (r?.statusCode !== 200) return reply(404)
  return new Response(r.stream, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export async function PUT(req: Request) {
  const { path, error } = target(req)
  if (!path) return error
  const body = await req.arrayBuffer()
  if (!body.byteLength) return reply(400)
  await put(path, body, { access: 'private', contentType: 'application/octet-stream', allowOverwrite: true })
  return reply(200, {})
}

export async function DELETE(req: Request) {
  const { path, error } = target(req)
  if (!path) return error
  await del(path)
  return reply(200, {})
}
