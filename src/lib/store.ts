import { useSyncExternalStore } from 'react'
import { db } from './db'
import { findSpot, nearestShelf, pxPerCm, shelfY } from './geometry'
import { ctx2d, toBlob, toCanvas } from './image'
import { uid, type Item, type ObjectRecord, type Scene } from './types'

export interface Asset {
  rec: ObjectRecord
  img: HTMLCanvasElement
  alpha: ImageData
  thumb: string
  /** Where the object touches the shelf, as fractions of its width: centre offset and width. */
  base: { offset: number; width: number }
}

export type SyncState = 'off' | 'busy' | 'ok' | 'offline' | 'denied'

interface State {
  ready: boolean
  scene: Scene
  selected: string | null
  mode: 'arrange' | 'shelves'
  /** What is being marked in shelves mode, and which mark is selected. */
  marking: 'shelves' | 'posts'
  line: string | null
  canUndo: boolean
  canRedo: boolean
  sync: SyncState
  toast: { text: string; undo?: boolean; key: number } | null
}

const empty: Scene = { photo: null, shelves: [], posts: [], items: [], library: [] }

let state: State = {
  ready: false,
  scene: empty,
  selected: null,
  mode: 'arrange',
  marking: 'shelves',
  line: null,
  canUndo: false,
  canRedo: false,
  sync: 'off',
  toast: null,
}
const listeners = new Set<() => void>()
const past: Scene[] = []
const future: Scene[] = []
let gestureStart: Scene | null = null

export const assets = new Map<string, Asset>()
export let photoImg: HTMLCanvasElement | null = null
const photos = new Map<string, HTMLCanvasElement>()

export const getState = () => state
export const isGesturing = () => gestureStart !== null
export const photoCanvas = (id: string) => photos.get(id)

/** Called after every change that other devices should see. */
let changed = () => {}
export const onChange = (fn: () => void) => {
  changed = fn
}
export function useStore() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => state,
  )
}

export function set(patch: Partial<State>) {
  state = { ...state, ...patch, canUndo: past.length > 0, canRedo: future.length > 0 }
  listeners.forEach((fn) => fn())
}

let toastKey = 0
let toastTimer = 0
export function toast(text: string, undoable = false) {
  clearTimeout(toastTimer)
  set({ toast: { text, undo: undoable, key: ++toastKey } })
  toastTimer = window.setTimeout(() => set({ toast: null }), undoable ? 6000 : 4500)
}

let saveTimer = 0
function save() {
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(flush, 250)
}
function flush() {
  clearTimeout(saveTimer)
  if (state.ready) db.saveScene(state.scene).catch(() => toast('השמירה במכשיר נכשלה. ייתכן שנגמר המקום.'))
}
addEventListener('visibilitychange', () => document.hidden && flush())

function setScene(scene: Scene) {
  photoImg = (scene.photo && photos.get(scene.photo.id)) ?? null
  const selected = scene.items.some((i) => i.id === state.selected) ? state.selected : null
  set({ scene, selected })
  save()
  changed()
}

/** Changes the scene as one undo step. Inside a gesture, the whole gesture is the step. */
export function edit(fn: (s: Scene) => Scene) {
  const next = fn(state.scene)
  if (next === state.scene) return
  if (!gestureStart) {
    past.push(state.scene)
    if (past.length > 100) past.shift()
    future.length = 0
  }
  setScene(next)
}

export function beginGesture() {
  gestureStart ??= state.scene
}
export function endGesture() {
  const start = gestureStart
  gestureStart = null
  if (start && start !== state.scene) {
    past.push(start)
    if (past.length > 100) past.shift()
    future.length = 0
    set({})
  }
}

function step(from: Scene[], to: Scene[]) {
  endGesture()
  const s = from.pop()
  if (!s) return
  to.push(state.scene)
  set({ toast: null })
  setScene(s)
}
export const undo = () => step(past, future)
export const redo = () => step(future, past)

export const patchItem = (id: string, patch: Partial<Item>) =>
  edit((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))

export function removeItem(id: string) {
  edit((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }))
  toast('החפץ הוסר מהמדף', true)
}

export function duplicateItem(id: string) {
  const it = state.scene.items.find((i) => i.id === id)
  if (!it) return
  const aspect = aspectOf(it.objId)
  const x = Math.min(it.x + it.h * aspect * 0.9, state.scene.photo!.w - (it.h * aspect) / 2)
  const copy = { ...it, id: uid(), x }
  edit((s) => ({ ...s, items: [...s.items, copy] }))
  set({ selected: copy.id })
}

export function reorderItem(id: string, dir: 1 | -1) {
  edit((s) => {
    const i = s.items.findIndex((x) => x.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= s.items.length) return s
    const items = [...s.items]
    ;[items[i], items[j]] = [items[j], items[i]]
    return { ...s, items }
  })
}

export const aspectOf = (objId: string) => {
  const a = assets.get(objId)
  return a ? a.img.width / a.img.height : 1
}

export function placeObject(objId: string, at?: { x: number; y: number }) {
  const { scene } = state
  const rec = assets.get(objId)?.rec
  if (!scene.photo || !rec) return
  const spot = findSpot(scene, aspectOf, objId, rec.cm)
  if (at) {
    const ppc = pxPerCm(scene, at.x, at.y)
    if (rec.cm && ppc) spot.h = rec.cm * ppc
    // The object is dropped by its middle, then settles on a shelf if one is close.
    spot.x = at.x
    spot.y = at.y + spot.h / 2
    const near = nearestShelf(scene.shelves, spot.x, spot.y)
    if (near && near.dist < spot.h * 0.4) spot.y = shelfY(near.shelf, spot.x)
  }
  const item: Item = { id: uid(), objId, ...spot, rot: 0, flip: false, bright: 0, warm: 0, shadow: 0.5 }
  edit((s) => ({ ...s, items: [...s.items, item] }))
  set({ selected: item.id, mode: 'arrange' })
}
async function buildAsset(rec: ObjectRecord): Promise<Asset> {
  const img = await toCanvas(rec.cut)
  const { width: w, height: h } = img
  const alpha = ctx2d(img).getImageData(0, 0, w, h)
  let x0 = w, x1 = 0
  for (let y = Math.floor(h * 0.96); y < h; y++)
    for (let x = 0; x < w; x++)
      if (alpha.data[(y * w + x) * 4 + 3] > 128) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
      }
  const base = x1 > x0 ? { offset: (x0 + x1) / 2 / w - 0.5, width: (x1 - x0) / w } : { offset: 0, width: 0.6 }
  return { rec, img, alpha, base, thumb: URL.createObjectURL(rec.cut) }
}

/** Adds or updates a library object. An edited cutout also updates wherever it is already placed. */
export async function saveObject(rec: ObjectRecord) {
  await db.saveObject(rec)
  const old = assets.get(rec.id)
  const next = await buildAsset(rec)
  assets.set(rec.id, next)
  if (old) {
    URL.revokeObjectURL(old.thumb)
    // Trimming more or less of the photo must not change how large the object itself looks.
    const k = rec.cm ? 1 : next.img.height / old.img.height
    setScene({ ...state.scene, items: state.scene.items.map((i) => (i.objId === rec.id ? { ...i, h: i.h * k } : i)) })
  } else {
    edit((s) => ({ ...s, library: [rec.id, ...s.library] }))
  }
}

export async function patchObject(id: string, patch: Partial<Pick<ObjectRecord, 'name' | 'cm'>>) {
  const a = assets.get(id)
  if (!a) return
  a.rec = { ...a.rec, ...patch }
  set({})
  changed()
  await db.saveObject(a.rec)
}

export function deleteObject(id: string) {
  edit((s) => ({ ...s, library: s.library.filter((o) => o !== id), items: s.items.filter((i) => i.objId !== id) }))
  toast('החפץ נמחק מהאוסף', true)
}

export async function setPhoto(file: Blob) {
  const canvas = await toCanvas(file, 2400)
  const id = uid()
  await db.savePhoto(id, await toBlob(canvas, 'image/jpeg', 0.92))
  photos.set(id, canvas)
  const { width: w, height: h } = canvas
  edit((s) => {
    const kx = s.photo ? w / s.photo.w : 1
    const ky = s.photo ? h / s.photo.h : 1
    return {
      ...s,
      photo: { id, w, h },
      shelves: [],
      posts: [],
      items: s.items.map((i) => ({ ...i, x: i.x * kx, y: i.y * ky, h: i.h * ky })),
    }
  })
  set({ mode: 'shelves', marking: 'shelves', line: null, selected: null })
  navigator.storage?.persist?.().catch(() => {})
}

/** Stores an image that arrived from another device, without touching the scene. */
export async function receiveObject(rec: ObjectRecord) {
  await db.saveObject(rec)
  const old = assets.get(rec.id)
  assets.set(rec.id, await buildAsset(rec))
  if (old) URL.revokeObjectURL(old.thumb)
}
export async function receivePhoto(id: string, blob: Blob) {
  await db.savePhoto(id, blob)
  photos.set(id, await toCanvas(blob))
}

/** Replaces the scene with a merged one. Undo restarts here: older steps would revert the other device's work. */
export function receiveScene(scene: Scene) {
  past.length = 0
  future.length = 0
  setScene(scene)
}

/** Scenes saved before shelves had their own widths kept one shared width, and no posts. */
function upgrade(s: Scene & { unitCm?: number | null }): Scene {
  const { unitCm = null, ...rest } = s
  return { ...rest, posts: s.posts ?? [], shelves: s.shelves.map((x) => ({ ...x, cm: x.cm ?? unitCm })) }
}

export async function init() {
  try {
    const scene = upgrade((await db.loadScene()) ?? empty)
    await db.prune(scene)
    if (scene.photo) {
      const blob = await db.photo(scene.photo.id)
      if (blob) photos.set(scene.photo.id, await toCanvas(blob))
      else scene.photo = null
    }
    for (const rec of await db.objects()) assets.set(rec.id, await buildAsset({ ...rec, v: rec.v ?? '0' }))
    scene.items = scene.items.filter((i) => assets.has(i.objId))
    scene.library = scene.library.filter((o) => assets.has(o))
    photoImg = (scene.photo && photos.get(scene.photo.id)) ?? null
    set({ ready: true, scene })
  } catch {
    set({ ready: true })
    toast('לא ניתן לשמור במכשיר הזה (ייתכן שזו גלישה פרטית). העבודה תימחק בסגירת הדף.')
  }
}
