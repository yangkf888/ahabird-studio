import { extendStudio } from "../../src/local/studio.js"

// Replace only S3 transport. Signing, registry, file validation and model HTTP
// calls stay on the same paths as a normal personal workspace.
export function fakeStore() {
  const requests = [],
    objects = new Map()
  const settings = {
    endpoint: "https://store.example.com",
    region: "auto",
    bucket: "media-test",
    prefix: "Studio/参考",
    linkType: "signed",
    expiresIn: 3600,
    forcePathStyle: true,
    strategy: "auto",
    accessKeyId: "studio-example-id",
    secretAccessKey: "studio-example-secret",
  }
  const state = { requests, objects, settings, readStatus: 206, putStatus: 200, headStatus: 200 }
  const storageRequest = async (raw, init) => {
    const url = new URL(raw),
      method = init.method
    const headers = new Headers(init.headers)
    requests.push({ url, method, headers, redirect: init.redirect })
    if (method === "HEAD") return new Response(null, { status: state.headStatus })
    if (method === "PUT") {
      const bytes = Buffer.from(await init.body.arrayBuffer())
      if (state.putStatus === 200) objects.set(url.pathname.split("/").at(-1), bytes)
      if (state.onWrite) await state.onWrite(init.signal)
      return new Response(null, { status: state.putStatus })
    }
    if (method === "GET") {
      const file = objects.get(url.pathname.split("/").at(-1))
      if (!file) return new Response(null, { status: 404 })
      return new Response(state.badRead ? "wrong file" : file.subarray(0, 32), { status: state.readStatus })
    }
    throw new Error("unexpected storage request")
  }
  return Object.assign(state, { extend: (db, library) => extendStudio(db, library, { storageRequest }) })
}
