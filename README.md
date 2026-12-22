# מדף

A Hebrew web app for planning what goes on a shelf unit. Upload a photo of the shelves, photograph plants and
accessories, and arrange the cutouts on the photo. Works on phones and computers.

```bash
npm install
npm run dev
```

- Everything runs in the browser. Photos and arrangements are kept in IndexedDB on the device and are not synced.
- Backgrounds are removed on the device with [ISNet general-use](https://huggingface.co/Ko033/isnet-general-use-onnx)
  (Apache-2.0, 46 MB, in `public/models`), run by `onnxruntime-web` in a worker.
- The host must send the COOP/COEP headers in `vercel.json`; without them cutouts still work, on one thread.
