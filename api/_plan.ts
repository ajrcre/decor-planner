import { createHash, timingSafeEqual } from 'node:crypto'

const sha256 = (s: string) => createHash('sha256').update(s).digest()

/**
 * Returns the storage folder for the request's plan key, or null when the key is not allowed.
 * PLAN_KEYS_SHA256 lists the allowed keys' hashes, so strangers cannot fill the storage.
 */
export function planFolder(req: Request) {
  const key = req.headers.get('authorization')?.match(/^Bearer ([\w-]{32,100})$/)?.[1]
  if (!key) return null
  const hash = sha256(key)
  const allowed = (process.env.PLAN_KEYS_SHA256 ?? '').split(',').map((h) => Buffer.from(h.trim(), 'hex'))
  return allowed.some((h) => h.length === hash.length && timingSafeEqual(h, hash))
    ? `plans/${hash.toString('hex').slice(0, 24)}`
    : null
}

export const reply = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json', ...headers },
  })
