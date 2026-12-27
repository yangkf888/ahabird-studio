import { createServer } from "node:http"
import { readFileSync } from "node:fs"
const image = readFileSync(new URL("../../../web/public/brand/lingguang-bird-icon.png", import.meta.url))
const clip = readFileSync(new URL("../../../web/public/home/hero/sunrise.mp4", import.meta.url))
export function silentAudio() {
  const buf = Buffer.alloc(8044)
  buf.write("RIFF")
  buf.writeUInt32LE(buf.length - 8, 4)
  buf.write("WAVEfmt ", 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(8000, 24)
  buf.writeUInt32LE(16000, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write("data", 36)
  buf.writeUInt32LE(buf.length - 44, 40)
  return buf
}
export async function mockService(port = 0, writingResponse) {
  const calls = []
  let failVideoQueryOnce = false
  const service = createServer(async (req, res) => {
    const pieces = []
    for await (const p of req) pieces.push(p)
    const raw = Buffer.concat(pieces)
    const payload = req.headers["content-type"]?.includes("application/json") ? JSON.parse(raw.toString()) : null
    calls.push({ url: req.url, method: req.method, data: payload, auth: !!req.headers.authorization })
    const reply = (obj) => {
      res.setHeader("Content-Type", "application/json")
      res.end(JSON.stringify(obj))
    }
    if (req.url === "/v1/models")
      return reply({ data: ["demo-text", "demo-image", "demo-video", "demo-audio"].map((id) => ({ id })) })
    if (writingResponse && req.url.startsWith("/v1beta/models/") && req.url.endsWith(":generateContent"))
      return reply(await writingResponse(payload))
    if (req.url === "/v1/chat/completions") {
      if (writingResponse) {
        const content = await writingResponse(payload)
        if (typeof content === "string")
          return reply({ choices: [{ message: { role: "assistant", content } }] })
        if (content !== undefined) return reply(content)
      }
      const target = payload.messages.findLast((item) => item.role === "user").content
      const tools = payload.messages.filter((item) => item.role === "tool")
      const call = (name, args) =>
        reply({
          choices: [
            {
              message: {
                role: "assistant",
                tool_calls: [
                  {
                    id: "tool-" + tools.length,
                    type: "function",
                    function: { name, arguments: JSON.stringify(args) },
                  },
                ],
              },
            },
          ],
        })
      if (target === "测试套图：一张主图一张详情图" && payload.tools) {
        if (!tools.length) return call("search_skills", { query: "商品详情页" })
        if (tools.length === 1) return call("load_skill", { id: "ecommerce_detail_images" })
        return call("prepare_image_set", {
          mainCount: 1,
          detailCount: 1,
          items: [
            { title: "主图", role: "main", prompt: "纯色背景的陶杯", aspectRatio: "1:1", referenceAssetIds: [] },
            {
              title: "详情图",
              role: "detail",
              prompt: "展示陶杯细腻釉色",
              aspectRatio: "3:4",
              referenceAssetIds: [],
            },
          ],
        })
      }
      if (target === "请制作自适应画幅的 2K 视频，时长 5 秒" && payload.tools)
        return call("generate_video", {
          title: "短片",
          prompt: "小鸟飞向树林",
          durationSeconds: 5,
          aspectRatio: "auto",
          resolution: "2K",
          referenceAssetIds: [],
        })
      if (target === "请生成视频" && payload.tools)
        return call("generate_video", {
          title: "临时测试",
          prompt: "小鸟",
          durationSeconds: 10,
          aspectRatio: "16:9",
          referenceAssetIds: [],
        })
      if (target === "请制作 5 秒视频" && payload.tools)
        return call("generate_video", {
          title: "临时测试",
          prompt: "小鸟",
          durationSeconds: 5,
          aspectRatio: "16:9",
          referenceAssetIds: [],
        })
      if (target === "工具测试：计算时间" && payload.tools) {
        if (!tools.length) return call("check_voiceover", { text: "雨天，纸鸟来了。", durationSeconds: 5 })
        return call("write_artifact", { title: "时长建议", text: tools[0].content })
      }
      const prompt = typeof target === "string" ? target : target[0].text
      const content = prompt.includes("三提分镜")
        ? "## 镜头 1\n少女捡起纸鸟。\n## 镜头 2\n灯火照亮信封。"
        : prompt.includes("二提主体")
          ? "## 青禾\n身穿深蓝色雨衣。\n## 纸鸟\n浅蓝色折纸。"
          : "本地模拟回复 · " + prompt.slice(0, 100)
      if (prompt.includes("等待停止"))
        return setTimeout(() => reply({ choices: [{ message: { content } }] }), 600).unref()
      return reply({ choices: [{ message: { content } }] })
    }
    if (req.url === "/v1/images/generations" || req.url === "/v1/images/edits")
      return reply({
        data: Array.from({ length: payload?.n ?? 1 }, () => ({ b64_json: image.toString("base64") })),
      })
    if (req.url === "/v1/audio/voices") return reply({ voice_id: "my-test-voice" })
    if (req.url === "/v1/music/generations") {
      res.setHeader("Content-Type", "audio/wav")
      res.end(silentAudio())
      return
    }
    if (req.url === "/v1/audio/speech") {
      res.setHeader("Content-Type", "audio/wav")
      res.end(silentAudio())
      return
    }
    if (req.url === "/v1/videos") {
      if (payload?.prompt === "模拟状态读取中断") failVideoQueryOnce = true
      return reply({ id: "clip-1", status: "queued" })
    }
    if (req.url === "/v1/videos/clip-1" && failVideoQueryOnce) {
      failVideoQueryOnce = false
      res.writeHead(503)
      res.end()
      return
    }
    if (req.url === "/v1/videos/clip-1") return reply({ status: "completed" })
    if (req.url === "/v1/videos/clip-1/content") {
      res.setHeader("Content-Type", "video/mp4")
      res.end(clip)
      return
    }
    if (req.url === "/v1/media/uploads")
      return reply({ media_id: "ref-1", upload: { url: origin + "/signed", method: "PUT", headers: {} } })
    if (req.url === "/signed") {
      res.end()
      return
    }
    if (req.url === "/v1/media/ref-1/complete") return reply({ url: origin + "/file.png" })
    res.writeHead(404)
    res.end()
  })
  await new Promise((resolve) => service.listen(port, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + service.address().port
  return {
    service,
    calls,
    origin,
    settings: {
      baseUrl: origin + "/v1",
      protocol: "ahabird",
      text: ["demo-text"],
      image: ["demo-image"],
      video: ["demo-video"],
      audio: ["demo-audio"],
    },
  }
}
