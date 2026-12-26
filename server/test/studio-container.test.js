import test from "node:test"
import assert from "node:assert/strict"
import { request } from "node:http"
import { boot } from "./helpers/studio-fixture.js"

function get(f, host, origin = "http://" + host, headers = {}) {
  return new Promise((resolve, reject) => {
    request(
      f.origin + "/api/info",
      { headers: { host, origin, "X-Studio-Client": "local", ...headers } },
      (res) => {
        res.resume()
        resolve(res.statusCode)
      },
    )
      .on("error", reject)
      .end()
  })
}

test("Compose accepts only explicit loopback authorities on its configured port and checks browser origins", async (t) => {
  const f = await boot(t, { container: "studio-sample" })
  const { host, port } = new URL(f.origin)
  const localhost = "localhost:" + port
  assert.equal(await get(f, host), 200)
  assert.equal(await get(f, localhost), 200)
  assert.equal(await get(f, localhost, f.origin), 403)
  assert.equal(await get(f, host, "https://foreign.invalid"), 403)
  assert.equal(await get(f, host, f.origin, { "Sec-Fetch-Site": "cross-site" }), 403)
  assert.equal(await get(f, "localhost:1"), 403)
  assert.equal(await get(f, "127.0.0.1:1"), 403)
  assert.equal(await get(f, "other.invalid:" + port, f.origin, { "X-Forwarded-Host": host }), 403)
  const native = await boot(t)
  assert.equal(await get(native, "localhost:" + new URL(native.origin).port), 403)
})

test("MCP launch, local HTTP access and backups use the intended Compose container", async (t) => {
  const container = "studio-sample"
  const f = await boot(t, { container })
  const project = await f.create()
  const { workspaceId } = await f.api("/info")
  const endpoint = "/agent/connection"
  const start = await f.api(endpoint)
  const grant = await f.api(endpoint, {
    version: start.version,
    action: "connect",
    projectId: project.id,
    access: "read",
    images: false,
  })
  assert.equal(grant.command, "docker")
  assert.deepEqual(grant.args, [
    "exec",
    "-i",
    container,
    "node",
    grant.entry,
    "mcp",
    "--data-dir",
    f.directory,
    "--workspace",
    workspaceId,
  ])
  assert.equal(grant.origin, f.origin)
  assert.equal((await f.api("/agent/http-config", { version: grant.version })).url, f.origin + "/mcp")
  assert.equal((await f.api("/backup", {})).container, container)
  assert.equal((await f.api(endpoint, { version: grant.version, action: "disconnect" })).enabled, false)
})
