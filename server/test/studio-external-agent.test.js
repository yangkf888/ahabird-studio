import test from "node:test"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { readFileSync, statSync, existsSync } from "node:fs"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { boot } from "./helpers/studio-fixture.js"

const execute = promisify(execFile)
const connection = "/agent/connection"
async function setup(t, access = "read", options = {}) {
  const f = await boot(t)
  await f.setup({ apiKey: "agent-test-key" })
  const p = await f.create()
  const state = await f.api(connection)
  assert.equal(state.enabled, false)
  const grant = await f.api(connection, {
    version: state.version,
    action: "connect",
    access,
    images: false,
    projectId: p.id,
    ...options,
  })
  assert.equal(grant.enabled, true)
  assert.ok(!JSON.stringify(grant).includes("agent-test-key"))
  const http = await f.api("/agent/http-config", { version: grant.version })
  const send = async (name, args = {}) => f.call("/agent/invoke", { name, arguments: args }, "POST", http.headers)
  async function invoke(...args) {
    const res = await send(...args)
    const data = await res.json()
    assert.equal(res.status, 200, args[0] + " " + data.message)
    return data
  }
  const disconnect = () => f.api(connection, { action: "disconnect", version: grant.version })
  return { ...f, grant, http, p, send, invoke, disconnect }
}
const client = () => new Client({ name: "studio-local-test", version: "1.0.0" })
const call = (client, name, args = {}) => client.callTool({ name, arguments: args })

test("MCP and CLI are opt-in, bound to one project, and a revoked session loses access", async (t) => {
  const f = await setup(t)
  const other = await f.create()
  const path = join(f.directory, ".studio-agent.json")
  assert.ok(existsSync(path))
  if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o777, 0o600)
  const contents = readFileSync(path, "utf8")
  assert.ok(!contents.includes("agent-test-key") && !contents.includes(f.p.title))
  const listed = await f.invoke("projects_list")
  assert.deepEqual(
    listed.items.map((p) => p.projectId),
    [f.p.id],
  )
  assert.equal((await f.call("/agent/invoke", { name: "studio_status" })).status, 401)
  assert.equal((await f.send("canvas_get_state", { projectId: other.id })).status, 403)
  assert.equal((await f.send("canvas_apply_ops", {})).status, 403)
  assert.equal((await f.send("canvas_view_image", {})).status, 403)
  assert.equal((await f.send("canvas_get_state", { other: "ignored" })).status, 400)
  const list = JSON.stringify(await f.invoke("canvas_list_models"))
  assert.ok(!list.includes(f.mock.origin) && !list.includes("agent-test-key"))
  assert.equal(
    (await fetch(f.origin + "/mcp", { method: "POST", headers: f.http.headers, body: "{}" })).status,
    406,
  )
  const cross = await fetch(f.origin + "/mcp", {
    method: "POST",
    headers: { ...f.http.headers, Origin: "https://other.example.com" },
    body: "{}",
  })
  assert.equal(cross.status, 403)
  await f.disconnect()
  assert.equal(existsSync(path), false)
  assert.equal((await f.send("studio_status")).status, 401)
  assert.equal((await fetch(f.origin + "/mcp", { method: "POST", body: "{}" })).status, 401)
})

test("canvas writes are atomic, idempotent, version checked and use the existing saved document", async (t) => {
  const f = await setup(t, "edit")
  let state = await f.invoke("canvas_get_state")
  const input = {
    expectedStateVersion: state.stateVersion,
    requestId: "layout-1",
    ops: [
      { type: "add_node", nodeType: "text", id: "txt", text: "纸飞机" },
      { type: "add_node", nodeType: "image", id: "photo", prompt: "飞向山间" },
      { type: "connect", source: "txt", target: "photo", id: "edge" },
      { type: "group_nodes", ids: ["txt", "photo"], id: "both", title: "开头" },
    ],
  }
  const first = await f.invoke("canvas_apply_ops", input)
  assert.deepEqual(first.createdNodeIds, ["txt", "photo"])
  assert.deepEqual(await f.invoke("canvas_apply_ops", input), first)
  assert.equal((await f.send("canvas_apply_ops", { ...input, requestId: "stale" })).status, 409)
  assert.equal((await f.send("canvas_apply_ops", { ...input, ops: [input.ops[0]] })).status, 409)
  state = await f.invoke("canvas_get_state")
  assert.equal(state.nodes.length, 2)
  assert.equal(state.edges.length, 1)
  assert.equal(state.groups.length, 1)
  const change = await f.invoke("canvas_apply_ops", {
    requestId: "layout-2",
    expectedStateVersion: state.stateVersion,
    ops: [
      { type: "move_nodes", positions: [{ id: "txt", x: 20, y: 44 }] },
      { type: "update_node", id: "txt", text: "纸鸟" },
      { type: "ungroup_nodes", id: "both" },
      { type: "disconnect", id: "edge" },
    ],
  })
  const saved = (await f.api("/projects/" + f.p.id)).item
  assert.equal(saved.stateVersion, change.stateVersion)
  assert.equal(saved.snapshot.nodes[0].data.outputText, "纸鸟")
  assert.equal(saved.snapshot.nodes[0].position.x, 20)
  assert.equal(saved.snapshot.edges.length, 0)
  assert.equal(saved.snapshot.groups.length, 0)
  assert.deepEqual((await f.invoke("canvas_get_nodes", { ids: ["txt", "missing"] })).missingIds, ["missing"])
  assert.equal(
    (
      await f.send("canvas_apply_ops", {
        requestId: "bad",
        expectedStateVersion: change.stateVersion,
        ops: [
          { type: "delete_node", id: "txt" },
          { type: "connect", source: "txt", target: "photo" },
        ],
      })
    ).status,
    400,
  )
  assert.equal((await f.invoke("canvas_get_state")).nodes.length, 2)
  assert.equal(f.mock.calls.length, 0)
})

test("external generations require a separate, single-use local confirmation and cannot auto-charge", async (t) => {
  const f = await setup(t, "edit")
  const state = await f.invoke("canvas_get_state")
  const request = { kind: "image", requestId: "make-1", expectedStateVersion: state.stateVersion, prompt: "纸飞机" }
  const result = await f.invoke("generation_request", request)
  assert.equal(result.status, "pending")
  assert.deepEqual(await f.invoke("generation_request", request), result)
  assert.ok(!result.key)
  const pending = await f.api("/agent/reviews")
  assert.equal(pending.items.length, 1)
  assert.equal(pending.items[0].confirmation.prompt, "纸飞机")
  assert.ok(!pending.items[0].key)
  assert.equal((await f.send("generation_submit", request)).status, 403)
  assert.equal(
    (await f.send("generation_request", { ...request, kind: "video", requestId: "no-duration" })).status,
    400,
  )
  const rejected = await f.invoke("generation_request", { ...request, requestId: "reject" })
  await f.api("/agent/review", { version: f.grant.version, taskId: rejected.taskId, approve: false })
  assert.equal((await f.invoke("generation_get_status", { taskId: rejected.taskId })).status, "rejected")
  assert.equal(f.mock.calls.length, 0)
  const body = { version: f.grant.version, taskId: result.taskId, approve: true }
  const approval = await f.api("/agent/review", body)
  assert.equal((await f.call("/agent/review", body)).status, 400)
  assert.equal((await f.done(approval.taskId)).status, "success")
  assert.equal((await f.invoke("generation_get_status", { taskId: result.taskId })).status, "success")
  assert.equal(f.mock.calls.length, 1)
  assert.equal((await f.api("/agent/reviews")).items.length, 0)
})

test("authorized workspace allows local asset insertion and reading only opted-in images", async (t) => {
  const f = await setup(t, "edit", { projectId: null, allProjects: true, images: true })
  const ref = await f.upload()
  const project = await f.invoke("project_create", { title: "商品", projectType: "commerce", requestId: "create" })
  assert.equal(project.projectType, "commerce")
  const { projectId } = project
  assert.equal((await f.invoke("assets_list")).items[0].assetId, ref.id)
  const placed = await f.invoke("canvas_insert_media", {
    expectedStateVersion: project.stateVersion,
    requestId: "asset",
    projectId,
    assetId: ref.id,
  })
  assert.equal((await f.invoke("canvas_list_references", { projectId })).items[0].assetId, ref.id)
  const image = await f.invoke("canvas_view_image", { projectId, assetId: ref.id })
  assert.equal(image.mimeType, "image/png")
  assert.ok(!image.path)
  const flow = await f.invoke("canvas_create_generation_flow", {
    requestId: "flow",
    expectedStateVersion: placed.stateVersion,
    projectId,
    mode: "image",
    prompt: "制作详情图",
    referenceNodeIds: placed.createdNodeIds,
  })
  assert.equal(flow.addedConnectionIds.length, 1)
  assert.equal(f.mock.calls.length, 0)
  await f.restart()
  assert.equal((await f.api(connection)).enabled, false)
  assert.equal((await f.api("/projects/" + projectId)).item.snapshot.nodes.length, 2)
})

test(
  "real SDK clients and standalone CLI share the same permissions and disconnect immediately",
  { timeout: 30000 },
  async (t) => {
    const f = await setup(t, "edit")
    const a = client(),
      b = client()
    const { command, args } = f.grant
    const home = { cwd: f.directory, timeout: 15000 }
    const run = (...more) => execute(command, [args[0], ...more, ...args.slice(2)], home)
    const config = JSON.parse((await run("config")).stdout)
    const cliEndpoint = config.mcpServers["ahabird-studio"]
    assert.deepEqual(cliEndpoint, { command, args })
    assert.equal(JSON.parse((await run("status")).stdout).connected, true)
    await a.connect(new StdioClientTransport({ ...cliEndpoint, cwd: f.directory, stderr: "pipe" }))
    await b.connect(
      new StreamableHTTPClientTransport(new URL(f.http.url), { requestInit: { headers: f.http.headers } }),
    )
    try {
      const descriptions = (await a.listTools()).tools
      assert.equal(descriptions.length, (await b.listTools()).tools.length)
      assert.equal(descriptions.find((t) => t.name === "canvas_get_state").annotations.readOnlyHint, true)
      assert.ok(!descriptions.some((t) => t.name === "canvas_view_image" || t.name === "project_create"))
      const state = (await call(a, "canvas_get_state")).structuredContent
      assert.equal(state.projectId, f.p.id)
      const result = await call(b, "canvas_create_text_nodes", {
        expectedStateVersion: state.stateVersion,
        requestId: "from-http",
        items: [{ text: "小鸟" }],
      })
      assert.ok(!result.isError)
      assert.equal((await call(a, "canvas_get_state")).structuredContent.nodes[0].text, "小鸟")
      assert.equal(JSON.parse((await run("state")).stdout).nodes.length, 1)
      await f.disconnect()
      assert.equal((await call(a, "canvas_get_state")).isError, true)
      await assert.rejects(run("status"))
    } finally {
      await a.close()
      await b.close()
    }
  },
)

test("local drafts survive external approvals, and edits or model changes invalidate pending requests", async (t) => {
  const f = await setup(t, "edit")
  const url = "/work/" + f.p.id
  await f.api(url + "/brief", { message: "未完成的本机创作", assetIds: [] })
  const state = await f.invoke("canvas_get_state")
  const args = { expectedStateVersion: state.stateVersion, kind: "text", prompt: "独立的任务" }
  const approve = (taskId) => f.call("/agent/review", { taskId, version: f.grant.version, approve: true })
  const first = await f.invoke("generation_request", { ...args, requestId: "1" })
  const approved = await approve(first.taskId)
  assert.equal(approved.status, 200)
  await f.done((await approved.json()).taskId)
  assert.equal((await f.api(url)).draft.message, "未完成的本机创作")
  const second = await f.invoke("generation_request", { ...args, requestId: "2" })
  await f.setup({ text: ["other"] })
  assert.equal((await approve(second.taskId)).status, 409)
  const third = await f.invoke("generation_request", { ...args, requestId: "3" })
  await f.invoke("canvas_create_text_nodes", {
    expectedStateVersion: state.stateVersion,
    requestId: "4",
    items: [{ text: "插入内容" }],
  })
  assert.equal((await approve(third.taskId)).status, 409)
  assert.equal(f.mock.calls.length, 1)
})

test("a scoped tool cannot read an unrelated asset or use it as a generation reference", async (t) => {
  const f = await setup(t, "edit", { images: true })
  const ref = await f.upload()
  assert.equal((await f.invoke("assets_list")).total, 0)
  assert.equal((await f.send("canvas_view_image", { assetId: ref.id })).status, 403)
  assert.equal(
    (
      await f.send("generation_request", {
        kind: "image",
        requestId: "img",
        expectedStateVersion: 0,
        prompt: "图片",
        assetIds: [ref.id],
      })
    ).status,
    403,
  )
  assert.equal(
    (await f.send("canvas_insert_media", { requestId: "ref", expectedStateVersion: 0, assetId: ref.id })).status,
    403,
  )
  assert.equal((await f.api("/agent/reviews")).items.length, 0)
  assert.equal(f.mock.calls.length, 0)
})
