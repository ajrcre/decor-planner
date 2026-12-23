import { db } from './db'
import { filesOf, merge, objectFile, photoFile, sameDoc, type PlanDoc } from './merge'
import { packObject, packPhoto, unpackObject } from './pack'
import { assets, getState, isGesturing, onChange, photoCanvas, receiveObject, receivePhoto, receiveScene, set, toast, type SyncState } from './store'

/**
 * Keeps this device's plan in step with the copy behind the private link (#plan=<key>).
 * The device always works from its own storage; syncing happens around it.
 * Storage allows about 2,000 writes a month, so saves are grouped and an idle tab stops asking.
 */
const SAVE_DELAY = 5_000
const SAVE_GAP = 15_000
const POLL = 45_000
const IDLE_AFTER = 5 * 60_000

interface Saved {
  key: string
  rev: string | null
  base: PlanDoc | null
}
const emptyDoc: PlanDoc = { photo: null, shelves: [], posts: [], items: [], library: [], objects: {}, files: [] }

let link: Saved | null = null
let running: Promise<void> | null = null
let again = false
let timer = 0
let lastSave = 0
let lastInput = Date.now()
let failures = 0

/** Set while this device and the link each hold a plan, and the person must choose. */
let choice: ((keep: 'link' | 'device') => void) | null = null
let choosing = () => {}
export const onChoosing = (fn: () => void) => {
  choosing = fn
}
export const needsChoice = () => choice !== null
export function choose(keep: 'link' | 'device') {
  const done = choice
  choice = null
  choosing()
  done?.(keep)
}

const setStatus = (sync: SyncState) => getState().sync !== sync && set({ sync })
export const planLink = () => (link ? `${location.origin}/#plan=${link.key}` : null)

function localDoc(): PlanDoc {
  const { scene } = getState()
  const ids = new Set([...scene.library, ...scene.items.map((i) => i.objId)])
  const objects: PlanDoc['objects'] = {}
  for (const id of ids) {
    const rec = assets.get(id)?.rec
    if (rec) objects[id] = { name: rec.name, cm: rec.cm, v: rec.v }
  }
  return { ...scene, objects, files: link?.base?.files ?? [] }
}

class Denied extends Error {}

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`/api/${path}`, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${link!.key}` },
  })
  if (res.status === 401) throw new Denied()
  if (!res.ok && res.status !== 404 && res.status !== 412) throw new Error(`${path}: ${res.status}`)
  return res
}

async function fetchPlan() {
  const res = await call('plan', { headers: link!.rev ? { 'X-Rev': link!.rev } : {} })
  if (res.status === 204) return 'same'
  if (res.status === 404) return null
  return { doc: (await res.json()) as PlanDoc, rev: res.headers.get('x-rev')! }
}

async function remember(rev: string | null, base: PlanDoc | null) {
  link = { key: link!.key, rev, base }
  await db.setKv('sync', link)
}

async function download(doc: PlanDoc) {
  const file = async (name: string) => {
    const res = await call(`file?name=${name}`)
    if (!res.ok) throw new Error(`missing ${name}`)
    return res.blob()
  }
  if (doc.photo && !photoCanvas(doc.photo.id)) {
    const blob = await file(photoFile(doc.photo.id))
    await receivePhoto(doc.photo.id, new Blob([blob], { type: 'image/jpeg' }))
  }
  const mine = link!.base?.objects ?? {}
  for (const [id, meta] of Object.entries(doc.objects)) {
    const have = assets.get(id)?.rec
    // Keep a cutout edited here since the last sync; the merge will keep it too.
    if (have && (have.v === meta.v || (mine[id] && have.v !== mine[id].v))) continue
    await receiveObject(await unpackObject(await file(objectFile(id, meta.v)), { id, ...meta }))
  }
}

async function upload(doc: PlanDoc, known: Set<string>) {
  const put = async (name: string, make: () => Promise<Blob>) => {
    if (known.has(name)) return
    const res = await call(`file?name=${name}`, { method: 'PUT', body: await make() })
    if (!res.ok) throw new Error(`upload ${name}`)
    known.add(name)
  }
  const canvas = doc.photo && photoCanvas(doc.photo.id)
  if (doc.photo && canvas) await put(photoFile(doc.photo.id), () => packPhoto(canvas))
  for (const [id, meta] of Object.entries(doc.objects)) {
    const rec = assets.get(id)?.rec
    if (rec?.v !== meta.v) throw new Error('object changed while uploading')
    await put(objectFile(id, meta.v), () => packObject(rec))
  }
}

/** Shows a merged document. Images it needs were downloaded already. */
function apply(doc: PlanDoc) {
  const { photo, shelves, posts, items, library, objects } = doc
  for (const [id, meta] of Object.entries(objects)) {
    const a = assets.get(id)
    if (a && (a.rec.name !== meta.name || a.rec.cm !== meta.cm)) {
      a.rec = { ...a.rec, name: meta.name, cm: meta.cm }
      db.saveObject(a.rec)
    }
  }
  receiveScene({ photo, shelves, posts, items, library })
}

const idle = async () => {
  while (isGesturing()) await new Promise((r) => setTimeout(r, 200))
}

/** First sync of a device that already has its own plan: one arrangement stays, and all objects do. */
async function firstMerge(theirs: PlanDoc) {
  const before = localDoc()
  if (!before.photo && !before.library.length) return theirs
  if (!before.photo) return merge(emptyDoc, before, theirs)
  if (!theirs.photo) return merge(emptyDoc, before, theirs)
  const keep = await new Promise<'link' | 'device'>((resolve) => {
    choice = resolve
    choosing()
  })
  const mine = localDoc()
  const [main, other] = keep === 'link' ? [theirs, mine] : [mine, theirs]
  const library = [...new Set([...main.library, ...other.library])]
  return { ...main, library, objects: { ...other.objects, ...main.objects }, files: theirs.files }
}

async function pull() {
  const remote = await fetchPlan()
  if (remote === 'same') return
  if (!remote) return remember(null, null)
  await download(remote.doc)
  const merged = link!.base ? null : await firstMerge(remote.doc)
  await idle()
  // No awaits between reading this device's state and applying the result, so no edit can slip between.
  const mine = localDoc()
  const next = merged ?? merge(link!.base!, mine, remote.doc)
  if (!sameDoc(next, mine)) apply(next)
  await remember(remote.rev, remote.doc)
}

async function push() {
  const doc = localDoc()
  if (link!.base ? sameDoc(doc, link!.base) : !doc.photo && !doc.library.length) return true
  const known = new Set(doc.files)
  await upload(doc, known)
  doc.files = [...known]
  const res = await call('plan', {
    method: 'PUT',
    body: JSON.stringify(doc),
    headers: { 'Content-Type': 'application/json', ...(link!.rev && { 'X-Rev': link!.rev }) },
  })
  if (res.status === 412) return false
  if (!res.ok) throw new Error('save failed')
  lastSave = Date.now()
  await remember(res.headers.get('x-rev'), doc)
  return true
}

/** Deletes images nothing refers to any more. Runs at startup only, because undo may need them. */
async function sweep() {
  const base = link?.base
  if (!base || !sameDoc(localDoc(), base)) return
  const used = new Set(filesOf(base))
  const unused = base.files.filter((f) => !used.has(f))
  if (!unused.length) return
  // The list shrinks first, so no device can count on a file that is about to go.
  const doc = { ...base, files: base.files.filter((f) => used.has(f)) }
  const res = await call('plan', { method: 'PUT', body: JSON.stringify(doc), headers: { 'X-Rev': link!.rev! } })
  if (!res.ok) return
  await remember(res.headers.get('x-rev'), doc)
  for (const f of unused) await call(`file?name=${f}`, { method: 'DELETE' })
}

export function syncNow(): Promise<void> {
  if (!link || getState().sync === 'denied') return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  clearTimeout(timer)
  setStatus('busy')
  running = (async () => {
    try {
      await pull()
      for (let i = 0; !(await push()); i++) {
        if (i > 4) throw new Error('too many conflicts')
        await pull()
      }
      failures = 0
      setStatus('ok')
    } catch (e) {
      if (e instanceof Denied) {
        setStatus('denied')
        toast('הקישור הפרטי לא תקף. העבודה נשמרת רק במכשיר הזה.')
      } else {
        console.warn('sync', e)
        setStatus('offline')
        schedule(Math.min(10 * 60_000, 30_000 * 2 ** failures++))
      }
    } finally {
      running = null
      if (again) {
        again = false
        schedule(SAVE_DELAY)
      }
    }
  })()
  return running
}

function schedule(delay: number) {
  clearTimeout(timer)
  timer = window.setTimeout(syncNow, Math.max(delay, lastSave + SAVE_GAP - Date.now()))
}

function connect(key: string) {
  link = { key, rev: null, base: null }
}

export async function startSync() {
  const fromUrl = () => location.hash.match(/^#plan=([\w-]{32,100})$/)?.[1]
  const saved = await db.kv<Saved>('sync').catch(() => undefined)
  const key = fromUrl() ?? saved?.key
  // Opening another plan's link reloads, so nothing from the old plan is still in flight.
  addEventListener('hashchange', () => {
    const next = fromUrl()
    if (next && next !== link?.key) location.reload()
  })
  if (!key) return
  if (saved?.key === key) link = saved
  else connect(key)
  // The key stays in the address, so a home-screen shortcut or bookmark keeps working.
  history.replaceState(null, '', `#plan=${key}`)

  const input = () => {
    const wasIdle = Date.now() - lastInput > IDLE_AFTER
    lastInput = Date.now()
    if (wasIdle) syncNow()
  }
  addEventListener('pointerdown', input, { passive: true })
  addEventListener('keydown', input)
  addEventListener('online', () => syncNow())
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastInput = Date.now()
      syncNow()
    } else if (link && (!link.base || !sameDoc(localDoc(), link.base))) syncNow()
  })
  setInterval(() => {
    if (!document.hidden && Date.now() - lastInput < IDLE_AFTER && getState().sync === 'ok') syncNow()
  }, POLL)
  await syncNow()
  await sweep().catch(() => {})
  onChange(() => {
    if (running) again = true
    else schedule(SAVE_DELAY)
  })
  if (link?.base && !sameDoc(localDoc(), link.base)) schedule(SAVE_DELAY)
}
