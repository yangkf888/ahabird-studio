# 选择调用方式与编写插件

同一个中转站有时会给不同的模型提供不同的接口。先看服务商的请求示例，找出 **路径、鉴权、参考素材格式和结果字段**。如果其中有一项不同，可以单独调整这个模型。

## 选用已有协议

1. 打开「模型设置 → 渠道」，选好渠道和密钥分组。点击模型行右侧的协议名称。
2. 在右上角的「模型用途」选择要配置的能力。对话、图片理解、视频理解、音频理解、图片生成、视频生成、语音和音乐可以分别指定接口。
3. 在协议列表中按名称或路径搜索，点击或用方向键浏览。高亮行是正在预览的协议，勾号标记当前绑定。例如服务商要求把图片请求发到 `/v1/chat/completions`，选择「图片生成与编辑」，再预览「Chat Completions」。
4. 核对请求路径、鉴权和素材传输后点「应用到生图」等对应按钮，回到渠道页再点「保存设置」。预览后点「取消」不会改变绑定。

![深色模式下的调用方式选择器](screenshots/call-methods.jpg)

调用方式按 **渠道、分组、模型和用途** 分开保存。其他分组里的同名模型保持原样。已有设置没有单独指定时沿用渠道默认协议。选择「沿用渠道默认」可以撤销单项指定。删除某个用途会移除它的单项指定。

「默认模型」决定调用哪个模型。「调用方式」决定怎样发请求、怎样读返回值。「上传通道」负责在需要时把参考文件换成外链。三项可以分别设置。详见[模型接入](local-providers.md)。

## 先试一个视频插件

视频生成内置 AhaBird 和通用 Videos。以下示例演示怎样自行接入一个异步任务接口，使用虚构路径和示例数据。

1. 在「分组模型」旁点「调用方式」，把右上角的类型切到「视频」，点「异步脚本示例」。也可以直接在视频模型的协议预览中打开示例，或下载 [video-demo.json](examples/call-methods/video-demo.json)，从「导入脚本包」导入后点「创建副本」。
2. 在「离线试跑」点「提交」和「运行示例」。结果的 `body.duration` 应为 `5`，`parsed.id` 应为 `demo-1`。
3. 切换到「查询」再运行。示例会把 `job.state = "ready"` 转成 `completed`，把 `job.file` 转成结果 URL。把 `ready` 改为 `rendering` 可观察等待状态。
4. 对照上游文档修改路径和鉴权，再修改 `build` 与 `parse`。用去掉敏感内容的请求和响应试跑。管理页点「保存到草稿」后可在模型上选用。若从具体模型进入，可点「保存并选用」。最后回到渠道页保存设置。

试跑只在本机服务转换示例 JSON，不读取项目文件，不上传素材，不访问模型或下载结果。省略 `body` 会使用所选模板构造请求。`parsed` 为 `null` 表示正式调用时沿用内置解析。试跑不会验证密钥、接口可用性或真实计费。

### 提交和查询的分工

```js
function build(ctx) {
  return {
    model: ctx.model,
    input: { text: ctx.prompt, images: ctx.images, videos: ctx.videos, audios: ctx.audios },
    duration: ctx.options.seconds,
    ratio: ctx.options.ratio
  }
}

function parse(ctx) {
  const job = ctx.response.job
  if (ctx.phase === "create") return { id: job.number }
  if (job.state === "ready") return { status: "completed", url: job.file }
  if (["waiting", "rendering"].includes(job.state)) return { status: "pending" }
  return { status: "failed" }
}
```

| 阶段 | 插件提供 | 工作台负责 |
| --- | --- | --- |
| 提交 | `paths.create`、`build(ctx)` 和提取任务 ID 的 `parse(ctx)` | 确认后提交一次 POST，收到编号后先保存编号和本次协议 |
| 查询 | `paths.poll` 中的 `{id}` 和解析状态的 `parse(ctx)` | 默认每 3 秒发起一次 GET，单次执行最多 600 次查询，整体超时 30 分钟 |
| 取回结果 | `{status: "completed", url}`、`{status: "completed", b64_json}`，或单独配置 `paths.content` | 下载并保存到当前项目。使用结果直链或后续跳转时不转发模型密钥 |
| 查询中断 | 无需插件自行重试 | 有任务 ID 时，在任务中心继续查询。按原调用方式查询，不再次创建任务 |

明确失败应返回 `{status: "failed"}`。未知状态请核对服务商记录和字段映射。未拿到任务 ID 时，先到上游核对是否已受理，避免重复提交。上游同步完成时可以直接返回 `{status: "completed", url}`，或交付视频文件。

修改脚本只影响新任务。恢复旧任务需保留原渠道、分组、地址、渠道协议和模型，重启后还需重新载入原分组的 Key。停止本地处理不会取消上游任务。

## 内置模板

| 用途 | 模板 ID | 接口特点 |
| --- | --- | --- |
| 生图 | `ahabird-image` | generations / edits，参考图通过已确认的上传通道转为外链 |
| 生图 | `openai-image` | Images，默认使用文件表单编辑，可按上传设置发送 JSON |
| 生图 | `openai-chat-image` | Chat Completions，识别图片字段、图片直链和 Markdown 图片 |
| 生图 | `openai-responses-image` | Responses，主模型需要支持 `image_generation` 工具 |
| 生图 | `gemini-image` | 原生 generateContent，参考图放入 `inlineData` |
| 生图 | `extra-body-image` | generations，参考图放入 `extra_body.image` |
| 生图 | `grok-image` | generations / edits，单图与多图分别使用 `image`、`images` |
| 视频 | `ahabird-video`、`openai-video` | 分别使用 AhaBird JSON 和通用 Videos。通用表单默认支持单张参考图 |
| 文本与理解 | `openai-chat-text`、`inline-chat-text` | Chat Completions，多轮消息与函数工具。前者沿用渠道的素材传输设置，后者使用内联素材 |
| 文本与理解 | `openai-text`、`anthropic-text` | Responses 或 Messages，支持文字和图片输入 |
| 文本与理解 | `gemini-text` | 原生 generateContent，图片、视频和音频用内联数据 |
| 语音 | `openai-audio`、`openai-chat-audio` | Speech 或对话音频 |
| 音乐 | `openai-music` | 音频文件、外链或 Base64 |

按模型实际支持的输入选择。视频理解需要在默认模型中单独指定。Chat、Responses、Gemini 和 Images 扩展生图模板每次只请求一张。工作台不会为了凑够张数自动重发生成请求。

## 脚本接口 v1

如果只有路径或认证方式不同，点「创建副本」，调整对应字段即可。需要转换数据时，填写同步 JavaScript 函数 `build(ctx)` 或 `parse(ctx)`，可只实现其中一个。脚本为空或函数返回 `null` 时沿用对应模板逻辑。每个函数独立执行，跨次状态请使用上游任务 ID。

### 路径与认证

- [服务地址](local-providers.md#地址与接口路径)只填根域名时会自动匹配版本。以 `/v1/` 开头时，`/v1` 代表已配置的兼容接口前缀。例如地址为 `https://relay.example.com/proxy/v1` 时，`/v1/images/generations` 会发送到 `/proxy/v1/images/generations`。原生路径 `/v1beta/models/{model}:generateContent` 则会发送到 `/proxy/v1beta/models/…`。
- 提交和编辑使用 POST。查询和结果下载使用 GET，路径必须含 `{id}`，也可以写成 `/v1/status?job={id}`。`{model}` 和 `{id}` 的值由工作台编码。只有模板支持的路径可以覆盖。插件清单中写 `"content": null` 可关闭单独的结果下载接口。
- `auth` 可选 `bearer`、`token`、`x-api-key`、`api-key`、`x-goog-api-key`。前两者分别写入 `Authorization: Bearer …` 和 `Authorization: Token …`。工作台用当前模型分组的密钥填充请求头。
- 脚本无法直接发送网络请求、读写文件、加载模块或获取分组密钥。v1 适用于单次提交、GET 查询与同步字段转换。需要专有签名、POST 轮询、回调服务器、流式事件或自有 SDK 时，可在自己的中转服务完成转换后对接。

### 请求和响应

| 字段 | 含义 |
| --- | --- |
| `ctx.phase` | `create`、`edit` 或 `poll`。有参考图并且模板定义了编辑路径时走 `edit` |
| `ctx.kind`、`ctx.model` | 调用类型和实际模型 ID |
| `build` 的 `ctx.prompt`、`ctx.body` | 本轮输入和模板请求体。文本模式保留模板中的历史消息、系统指令和工具参数会更可靠 |
| `ctx.options` | 按用途提供 `ratio`、`resolution`、`size`、`count`、`quality`、`transparent`、`seconds`、`mode`、`generateAudio`、`watermark`、`voice`、`speed`、`instructions`、`instrumental` |
| `ctx.images`、`ctx.videos`、`ctx.audios` | 各类参考素材的占位符数组 |
| `ctx.files` | 按原顺序提供 `type`、`mimeType`、`value`、`base64`。正式提交前工作台才会解析占位符 |
| `parse` 的 `ctx.response`、`ctx.taskId` | 上游返回的 JSON 和查询阶段的任务编号 |

图片档位为 `1K`、`2K`、`3K`、`4K`、`8K`。视频档位为 `480p`、`720p`、`768p`、`1080p`、`2K`、`4K`。脚本可从 `ctx.options.resolution` 读取档位。当 `ctx.options.ratio` 为 `auto` 时，画幅由模型决定。若上游要求 `adaptive` 等写法，请在 `build` 中转换。

固定画幅下，AhaBird 统一生图协议将分辨率换算为图片长边，按比例计算短边并对齐到最接近的 16 像素。例如选择 2K，16:9 发送 `2048x1152`，9:16 发送 `1152x2048`，21:9 发送 `2048x880`。内置 Images 和 Responses 生图保留 1K 下的 3:2、2:3 标准预设 `1536x1024`、`1024x1536`。明确填写的宽高优先。选择自适应画幅时，只用 `size` 指定尺寸的图片模板会发送 `auto`。

固定画幅下，视频文件表单将 2K、4K 的短边分别换算为 1440、2160 像素。自适应时，内置视频表单省略 `size`，视频 JSON 保留 `resolution` 并省略 `ratio`。

`build` 应返回一个请求体对象。提交时路径、鉴权和请求方法由工作台处理。每个参考素材须原样使用一个占位符，勿重复、删减或拼入其他字符串。图片与视频脚本可以选择 `inline` 内联数据、`file` 文件表单或 `url` 已确认的外链。文件字段需放在表单顶层，可用数组。只有需要纯 Base64 时才用 `file.base64`，已选外链的文件不能切换成内联。

`parse` 返回值按用途决定。文本可返回字符串或 `{content, tool_calls}`，工具调用按 Chat Completions 结构提供。图片可返回 `[{url}]` 或 `[{b64_json}]`。语音和音乐可返回 `{url}` 或 `{b64_json}`。结果网址须来自上游响应。二进制媒体响应可直接交付。大段响应字符串会作为占位符传给脚本，原样返回可用于媒体数据。

## 分享与导入

「分组模型 → 调用方式」可以管理脚本库。选中一项后点预览区的「导出」可单独下载，也可点「导出全部」。包内只有模板设置和脚本内容，渠道、模型绑定和分组密钥由使用者自己配置。不要把密钥、私有地址或用户内容写进脚本、示例和说明。分享前请检查导出的文件。

- **JSON** 使用 `{"format":"ahabird-studio-call-scripts","version":1,"scripts":[…]}`。每项包含 `base`、`name`，可填写 `type`、`description`、`auth`、`references`、`paths` 和内嵌 `script`。参考[可导入的完整示例](examples/call-methods/video-demo.json)。
- **ZIP** 根目录保留 `manifest.json`。每一项用 `file` 指向 `scripts/0.js` 这样的相对路径，替代内嵌的 `script`。修改后直接将 `manifest.json` 和 `scripts/*.js` 放入 ZIP，避免额外的外层目录和系统文件。
- 选择「导入脚本包」，展开核对路径、鉴权和代码，勾选需要的脚本后加入「插件」。导入过程只编译检查脚本。导入项与内置模板都可以另存为自定义脚本。在使用中的调用方式需要先解除绑定才能删除。内置项只能隐藏，可以恢复。
- 单包不超过 3 MiB，每份脚本最多 32 KiB。工作空间最多保存 128 份插件和自定义脚本，合计最多 2 MiB。脚本在独立的 QuickJS 环境中执行，有运行时间和内存限制。
- 按模型配置接口和用脚本扩展协议的思路参考 [Infinite Canvas](https://github.com/basketikun/infinite-canvas)。Studio 使用自己的 v1 脚本包，其他项目直接访问 HTTP 或依赖 Node.js 的脚本需要先改成这里的转换函数。

脚本可以看到本次模型输入和返回内容，也能改变发送给所选上游的参数。只使用可信来源的脚本。测试时请使用虚构内容，真实模型请求可能产生费用。
