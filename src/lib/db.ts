import type { ObjectRecord, Scene } from './types'

type StoreName = 'kv' | 'photos' | 'objects'

let opening: Promise<IDBDatabase> | null = null

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('decor-planner', 1)
    req.onupgradeneeded = () => {
      for (const name of ['kv', 'photos', 'objects']) req.result.createObjectStore(name)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return opening
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const req = fn(tx.objectStore(store))
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}

export const db = {
  loadScene: () => run<Scene | undefined>('kv', 'readonly', (s) => s.get('scene')),
  kv: <T>(key: string) => run<T | undefined>('kv', 'readonly', (s) => s.get(key)),
  setKv: (key: string, value: unknown) => run('kv', 'readwrite', (s) => s.put(value, key)),
  saveScene: (scene: Scene) => run('kv', 'readwrite', (s) => s.put(scene, 'scene')),
  photo: (id: string) => run<Blob | undefined>('photos', 'readonly', (s) => s.get(id)),
  savePhoto: (id: string, blob: Blob) => run('photos', 'readwrite', (s) => s.put(blob, id)),
  objects: () => run<ObjectRecord[]>('objects', 'readonly', (s) => s.getAll()),
  saveObject: (o: ObjectRecord) => run('objects', 'readwrite', (s) => s.put(o, o.id)),
  /** Undo can bring back deleted photos and objects, so unused ones are only dropped at startup. */
  async prune(scene: Scene) {
    const used = new Set([...scene.library, ...scene.items.map((i) => i.objId)])
    for (const key of await run('objects', 'readonly', (s) => s.getAllKeys()))
      if (!used.has(String(key))) await run('objects', 'readwrite', (s) => s.delete(key))
    for (const key of await run('photos', 'readonly', (s) => s.getAllKeys()))
      if (key !== scene.photo?.id) await run('photos', 'readwrite', (s) => s.delete(key))
  },
}
