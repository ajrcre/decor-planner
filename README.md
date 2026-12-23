# מדף

A Hebrew web app for planning what goes on a shelf unit. Upload a photo of the shelves, photograph plants and
accessories, and arrange the cutouts on the photo. Works on phones and computers.

```bash
npm install
npm run dev
```

- Photos and arrangements are kept in IndexedDB on the device, and all editing works offline.
- Opening `/#plan=<key>` syncs the plan with a private Vercel Blob store through the functions in `api/`. Without a
  key nothing leaves the device.

## Private links

A key is any random string of 32 to 100 letters, digits, `-` or `_`. `PLAN_KEYS_SHA256` holds the SHA-256 hashes of the
allowed keys, comma separated, and each key has its own plan. To revoke a link, remove its hash and redeploy. The store
also needs `BLOB_READ_WRITE_TOKEN`, which Vercel adds when a Blob store is connected.

`npm test` covers how edits from two devices are merged.

## Notes

- Backgrounds are removed on the device with [ISNet general-use](https://huggingface.co/Ko033/isnet-general-use-onnx)
  (Apache-2.0, 46 MB, in `public/models`), run by `onnxruntime-web` in a worker.
- The host must send the COOP/COEP headers in `vercel.json`; without them cutouts still work, on one thread.
