import { once } from "node:events"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, readFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"
import { createStudioServer } from "../../src/local/http.js"
import { mockService } from "./studio-provider.js"
export const image = readFileSync(
  new URL("../../../web/public/brand/lingguang-bird-icon.png", import.meta.url),
)
export async function boot(t, { extend, container, writingResponse } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "studio-acceptance-"))
  const mock = await mockService(0, writingResponse)
  let server, origin
  async function start() {
    server = createStudioServer({ directory, extend, container })
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    origin = "http://127.0.0.1:" + server.address().port
  }
  await start()
  async function close(service) {
    if (!service.listening) return
    const end = once(service, "close")
    service.close()
    service.closeAllConnections()
    await end
  }
  t.after(async () => {
    await close(server)
    await close(mock.service)
    rmSync(directory, { recursive: true, force: true })
  })
  function call(path, body, method, headers = {}) {
    return fetch(origin + "/api" + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { "X-Studio-Client": "local", ...headers },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    })
  }
  async function api(...args) {
    const response = await call(...args),
      value = await response.json()
    assert.equal(response.status, 200, args[0] + " " + (value.message ?? ""))
    return value
  }
  const setup = (data = {}) => api("/settings", { ...mock.settings, ...data }, "PUT")
  const create = async (type = "canvas", extra = {}) =>
    (await api("/projects", { projectType: type, idempotencyKey: randomUUID(), title: "纸飞机", ...extra })).item
  const upload = async () =>
    (
      await api("/assets", image, "POST", {
        "X-Filename": encodeURIComponent("纸飞机.png"),
        "Content-Type": "image/png",
      })
    ).asset
  async function done(id) {
    for (let i = 0; i < 150; i++) {
      const job = await api("/jobs/" + id)
      if (!["running", "queued"].includes(job.status)) return job
      await wait(25)
    }
    assert.fail("Local job did not complete")
  }
  async function generate(input) {
    const plan = await api("/jobs/prepare", input)
    const job = await api("/jobs/submit", { key: plan.key })
    const value = await done(job.id)
    assert.equal(value.status, "success", value.error ?? "")
    return value
  }
  return {
    call,
    api,
    done,
    generate,
    setup,
    create,
    upload,
    mock,
    directory,
    get origin() {
      return origin
    },
    restart: async () => {
      await close(server)
      await start()
    },
  }
}
