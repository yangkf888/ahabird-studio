# Agent 配置与命令行

## 使用内置 Agent

打开「模型设置 → Agent 配置 → 内置 Agent」或「默认模型」。视频理解、音频理解和图片理解都可以从已启用的渠道中直接搜索选择。视频理解需单独指定支持视频输入的模型。仅在图片或音频理解未设置时，才会沿用对话模型。

普通问答不会预选 Skill。手动选择的 Skill 会出现在确认页。允许调用工具时，Agent 可以根据实际需求检索或阅读方法。外部客户端调用 `canvas_list_models` 时，`understanding` 是视频理解，`audioUnderstanding` 是音频理解，`video` 和 `audio` 分别用于视频生成与语音合成。

画布、小说和漫剧都能在右侧新建对话。同一项目中的各段对话只带入各自的近期消息，仍共用项目内已采用的文稿。请在发送前核对确认页列出的上下文。新对话不会删除原对话，也不会创建新项目。旧版对话归到同一个初始会话。

「历史对话」按项目列出已发对话和本标签页的草稿，点「全部历史对话」可按标题搜索。切回对话时最多显示最近 200 条消息，送给模型的历史条数由创作方式和 Agent 配置决定。关闭标签页后，未发送草稿可能消失。重要正文请在编辑器中保存版本。

| 设置 | 生效方式 |
| --- | --- |
| 允许调用工具 | 开启后可以检索 Skill、计算口播时长或制作媒体方案。关闭后只请求一次回复。 |
| 每轮调用上限 | 默认 4 次，范围 1 到 8 次。填写 1 时不再提供工具回合。上限显示在生成确认页。 |
| 历史消息 | 默认最近 12 条，范围 0 到 40 条。填 0 可不发送之前的对话，已采用稿件和主动选择的素材单独处理。 |
| 思考强度 | 默认使用服务商设置，明确选择其他项时，会给 Agent 的对话请求附加 `reasoning_effort`。只在服务支持时启用。 |
| 附加创作指令 | 随内置 Agent 的系统指令一起发送，适合填写风格、格式和偏好。不要放置密钥、账户或隐私信息。 |

点「保存设置」后生效。内置对话不依赖外部 MCP，也不会启动其他客户端。

## 连接外部助手

1. 启动 Studio，打开希望授权的项目。点击左侧「模型设置 → Agent 配置 → 外部连接」。
2. 在「允许访问」选择单个项目，建议初次使用保留只读。要让外部助手编辑节点或申请生成，需要切换到「可编辑画布、申请生成」。读取原图另有独立开关。
3. 点「启用本次连接」。这个开关立即生效，和保存模型配置分开。首次调用之前显示「已启用，等待调用」。操作成功后可以看到调用次数和时间。
4. 选择「MCP JSON」或「Codex TOML」，把配置合并到可信客户端的 MCP 设置里，保留已有的服务器条目。也可以用「复制配置说明」交给自己的助手。直接启动时会填入本机 Node 路径和工作目录。使用 Docker 时会生成带容器名称的 `docker exec -i` 命令。
5. 重新加载客户端，先执行 `studio_status` 和 `projects_list`。写入前使用 `canvas_get_state` 读取当前版本号。请让客户端保持手动工具审批，尤其要仔细核对删除和批量修改操作。
6. 用完后点击「断开连接」。工作台重启后也需要重新启用并重新连接。移动了应用或工作目录时，请再次复制配置。

工作台使用 [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/) 支持标准输入输出和 [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)。客户端能启动本地进程时优先选 stdio。只接受 HTTP 配置的本机客户端可使用「HTTP → 复制含令牌配置」。请勿把包含访问令牌的配置贴到公开聊天、截图或代码仓库。不要把本机服务通过公网隧道转发给其他人。

### 权限与确认

- 单项目连接不允许跨项目访问，不会因切换网页而改投其他画布。整个工作空间授权会扩大到所有项目和本机素材库，且编辑模式允许新建项目。
- 读取工具返回已保存在本机的数据。未保存的画布草稿不会同步给外部模型。图片原件默认不提供，允许后仅限授权范围内、4 MiB 以内的 PNG、JPEG 或 WebP 文件。外部助手可能将读取的资料发给它的服务商。
- 编辑权限允许直接修改画布，包括删除节点和连线。提交修改必须传入最新版本和请求编号。版本冲突时请先重新读取，核对差异后再发起新操作。只读与编辑工具均无模型密钥读取、任意文件路径、系统命令执行或插件安装接口。
- 外部生成申请会出现在个人版窗口，需在 5 分钟内单独确认。未确认或被拒绝时不发送模型请求，也不上传参考素材。没有自动重发机制。确认后外部模型服务可能收费。断开连接不会撤回已经提交的生成。
- 连接启动时在工作目录写入受限的 `.studio-agent.json`，只用于此次会话。请保护本机工作目录及登录账户。模型配置、连接凭据与项目备份分别管理。

## CLI

Docker 用户可在「设置 → Agent 配置 → CLI」复制命令，在运行 Docker 的电脑上执行。默认容器可用 `docker compose exec -T studio node server/scripts/studio.mjs status` 测试。外部助手所在环境需能运行 Docker 命令，或选择本机 HTTP 接入。更换容器名称或工作空间后请重新复制配置。

### 直接用 Node.js 运行

在解压目录或项目根目录执行。已有 Studio 进程时复用它，其他命令按当前工作目录的授权执行。若应用使用自定义工作目录，所有命令都加上同一个 `--data-dir "工作目录"`。也可以从设置页直接复制带绝对路径的命令。

```sh
node server/scripts/studio.mjs --help
node server/scripts/studio.mjs serve --open
```

启用外部连接后，在另一个终端检查状态。

```sh
node server/scripts/studio.mjs status
node server/scripts/studio.mjs config --format json
node server/scripts/studio.mjs config --format toml
node server/scripts/studio.mjs projects
node server/scripts/studio.mjs state
node server/scripts/studio.mjs models
node server/scripts/studio.mjs skills 分镜
node server/scripts/studio.mjs assets
node server/scripts/studio.mjs tools
```

源码版也可用 `npm run studio -- status`。`node server/scripts/studio.mjs mcp` 供客户端启动，标准输出只承载 MCP 消息。

单项目连接下，读取当前画布后，假设版本号为 0，可以用以下命令创建一张文字卡。请根据实际结果替换版本号。每个新操作使用新的 `requestId`，相同操作重试时沿用原编号。

```sh
node server/scripts/studio.mjs call canvas_create_text_nodes --stdin <<'JSON'
{
  "expectedStateVersion": 0,
  "requestId": "outline-001",
  "items": [{ "title": "开场", "text": "纸飞机穿过清晨的山谷。" }]
}
JSON
```

上面的多行输入适合 macOS 或 Linux 终端。工具也接受单个 JSON 字符串参数。整个工作空间授权下必须在操作参数中指定 `projectId`，使用 `state 项目ID` 查看快照。生成申请的 `taskId` 可交给 `generation_get_status` 查询。

### 工具速查

| 任务 | 工具 |
| --- | --- |
| 连接、项目 | studio_status、projects_list、project_create |
| 查看画布 | canvas_get_state、canvas_get_nodes、canvas_list_references、canvas_list_models |
| 编辑画布 | canvas_apply_ops、canvas_create_text_nodes、canvas_create_generation_flow、canvas_insert_media |
| 素材与图片 | assets_list、canvas_view_image |
| 技能与提示词 | skills_search、prompts_search |
| 读取文稿 | writing_list、writing_read |
| 申请与查进度 | generation_request、generation_get_status |

最多 19 个工具，实际清单按授权动态变化。`tools` 命令可查看完整输入字段。`canvas_apply_ops` 支持添加、修改、移动及删除节点，连线、断开、分组、解组和调整视口。创建生成节点只准备流程，需要生成时再申请。视频必须提供明确的秒数。

## 常见问题

- 找不到连接时，检查个人版是否在运行、工作目录是否一致，以及是否在界面启用了本次连接。
- 已启用但没有成功调用时，检查是否已重新加载 MCP 客户端。HTTP 模式请重新复制当前令牌。stdio 模式无需把令牌写进配置。
- 不能写入时，先看访问范围和画布版本。不会自动切换项目，也不会强行覆盖已有操作。
- 任务未发出时，看个人版中的待确认入口，再核对模型和分组的 Key。模型或项目变化后，旧申请需要重新核对。
