import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'

ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl }
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
ort.env.logLevel = 'error'

const MODEL_URL = '/models/isnet-q8.onnx'
const CACHE = 'cutout-model-v1'

export type CutoutReply =
  | { type: 'progress'; value: number }
  | { type: 'done'; id: number; alpha: Uint8ClampedArray<ArrayBuffer> }
  | { type: 'error'; id: number; message: string }

const reply = (m: CutoutReply, transfer: Transferable[] = []) => self.postMessage(m, { transfer })

async function fetchModel() {
  const cache = 'caches' in self ? await caches.open(CACHE).catch(() => null) : null
  const hit = await cache?.match(MODEL_URL)
  if (hit) return hit.arrayBuffer()
  const res = await fetch(MODEL_URL)
  // A static host may answer a missing file with index.html.
  if (!res.ok || !res.body || res.headers.get('content-type')?.includes('text/html')) throw new Error('model unavailable')
  const total = Number(res.headers.get('content-length')) || 45_902_969
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let got = 0
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    got += value.length
    reply({ type: 'progress', value: Math.min(1, got / total) })
  }
  const blob = new Blob(chunks)
  await cache?.put(MODEL_URL, new Response(blob)).catch(() => {})
  return blob.arrayBuffer()
}

let session: Promise<ort.InferenceSession> | null = null
function getSession() {
  session ??= fetchModel().then((buf) => ort.InferenceSession.create(buf, { executionProviders: ['wasm'], logSeverityLevel: 3 }))
  session.catch(() => (session = null))
  return session
}

/** Drops faint haze and stray specks: keeps blobs at least 4% the size of the largest. */
function clean(a: Uint8ClampedArray, n: number) {
  const label = new Int32Array(n * n)
  const sizes = [0]
  const stack: number[] = []
  for (let s = 0; s < a.length; s++) {
    if (label[s] || a[s] < 24) continue
    const id = sizes.length
    let size = 0
    label[s] = id
    stack.push(s)
    while (stack.length) {
      const p = stack.pop()!
      size++
      const x = p % n
      const visit = (q: number) => {
        if (!label[q] && a[q] >= 24) {
          label[q] = id
          stack.push(q)
        }
      }
      if (x > 0) visit(p - 1)
      if (x < n - 1) visit(p + 1)
      if (p >= n) visit(p - n)
      if (p < n * n - n) visit(p + n)
    }
    sizes.push(size)
  }
  const min = sizes.reduce((m, v) => Math.max(m, v), 0) * 0.04
  for (let i = 0; i < a.length; i++) if (sizes[label[i]] < min || !label[i]) a[i] = 0
}

self.onmessage = async (e: MessageEvent<{ id: number; n: number; rgba: Uint8ClampedArray }>) => {
  const { id, n, rgba } = e.data
  try {
    const s = await getSession()
    const px = n * n
    const input = new Float32Array(px * 3)
    for (let i = 0; i < px; i++)
      for (let c = 0; c < 3; c++) input[c * px + i] = rgba[i * 4 + c] / 255 - 0.5
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, n, n]) })
    const m = out[s.outputNames[0]].data as Float32Array
    let lo = Infinity, hi = -Infinity
    for (const v of m) {
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    const alpha = new Uint8ClampedArray(px)
    for (let i = 0; i < px; i++) alpha[i] = (((m[i] - lo) / (hi - lo || 1) - 0.12) / 0.73) * 255
    clean(alpha, n)
    reply({ type: 'done', id, alpha }, [alpha.buffer])
  } catch (err) {
    reply({ type: 'error', id, message: String(err) })
  }
}
