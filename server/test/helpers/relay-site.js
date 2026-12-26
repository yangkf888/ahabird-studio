import { createServer } from "node:http"
import { once } from "node:events"

// A local relay implementing both the media ticket protocol and a multipart
// endpoint. Request records are used only by isolated tests.
export async function relaySite() {
  const calls = []
  const objects = new Map()
  const state = { calls, objects, pending: 0, limited: 0 }
  const server = createServer(async (req, res) => {
    const parts = []
    for await (const chunk of req) parts.push(chunk)
    const bytes = Buffer.concat(parts)
    const url = new URL(req.url, state.origin)
    const path = url.pathname
    const record = { path, headers: req.headers, bytes, method: req.method }
    calls.push(record)
    const reply = (value, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json", "Retry-After": "0.01" })
      res.end(JSON.stringify(value))
    }
    const now = Math.floor(Date.now() / 1000)
    if (path === "/v1/models") return reply({ data: [{ id: "studio-test-image" }, { id: "studio-test-text" }] })
    if (path === "/v1/media/uploads") {
      if (state.limited-- > 0) return reply({ error: { code: "limited" } }, 429)
      const input = JSON.parse(bytes)
      const id = "med_" + (objects.size + 1)
      objects.set(id, { input })
      return reply(
        {
          media_id: id,
          complete_by: now + 900,
          upload: {
            method: "PUT",
            url: state.writeURL ?? state.origin + "/signed/" + id + "?ticket=upload-only",
            expires_at: now + 300,
            headers: {
              "content-type": input.content_type,
              "if-none-match": "*",
              "cache-control": "private, no-store",
              authorization: "do-not-forward",
              cookie: "do-not-forward",
              host: "ignored",
              "x-api-key": "do-not-forward",
            },
          },
        },
        201,
      )
    }
    if (path.startsWith("/signed/")) {
      if (state.redirect) {
        res.writeHead(307, { Location: "/redirected" })
        return res.end()
      }
      objects.get(path.split("/").pop()).bytes = bytes
      if (state.pause) await state.pause()
      res.writeHead(204)
      return res.end()
    }
    if (path.endsWith("/complete")) {
      const id = path.split("/").at(-2)
      const item = objects.get(id)
      if (state.pending-- > 0) return reply({ error: { code: "media_not_ready" } }, 409)
      if (state.fail) return reply({ error: { message: "upstream-private-text" } }, 403)
      return reply({
        media_id: id,
        url: state.readURL ?? state.origin + "/external/" + id + "?ticket=download-only",
        url_expires_at: state.expired ? now - 120 : now + 3600,
        expires_at: now + 86400,
        size: item.bytes.length,
        mime_type: item.input.content_type,
      })
    }
    if (path === "/forms/send") {
      const form = await new Response(bytes, {
        headers: { "content-type": req.headers["content-type"] },
      }).formData()
      const file = form.get("picture")
      if (!file) return reply({ error: "file required" }, 400)
      const id = "form_" + (objects.size + 1)
      objects.set(id, { bytes: Buffer.from(await file.arrayBuffer()), type: file.type, name: file.name })
      return reply({
        data: [{ link: state.readURL ?? state.origin + "/external/" + id + "?ticket=download-only" }],
      })
    }
    if (path.startsWith("/external/")) {
      const original = objects.get(path.split("/").pop()).bytes
      res.writeHead(req.headers.range ? 206 : 200)
      return res.end(state.corrupt ? Buffer.from("wrong") : req.headers.range ? original.subarray(0, 32) : original)
    }
    if (path === "/v1/chat/completions") {
      const data = JSON.parse(bytes)
      const content = data.messages.at(-1).content
      return reply({
        choices: [{ message: { role: "assistant", content: "收到 " + (content[1]?.image_url?.url ?? "素材") } }],
      })
    }
    if (path === "/v1/images/edits") {
      const data = JSON.parse(bytes)
      const link = data.images?.[0]?.image_url
      if (!link || new URL(link).origin !== state.origin) return reply({ error: "wrong link" }, 400)
      const ref = await fetch(link)
      return reply({ data: [{ b64_json: Buffer.from(await ref.arrayBuffer()).toString("base64") }] })
    }
    return reply({ error: "unexpected request" }, 404)
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  state.origin = "http://127.0.0.1:" + server.address().port
  state.close = () => {
    server.close()
    server.closeAllConnections()
  }
  return state
}
