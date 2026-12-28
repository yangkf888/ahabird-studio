<p align="center">
  <img src="web/public/brand/lingguang-bird-icon.png" width="80" height="80" alt="灵光鸟">
</p>

<h1 align="center">AhaBird Studio</h1>

<p align="center">
  <a href="https://github.com/yangkf888/ahabird-studio/stargazers"><img src="https://img.shields.io/github/stars/yangkf888/ahabird-studio?style=flat-square&amp;logo=github&amp;label=stars&amp;color=007ec6" alt="GitHub Stars"></a>
  <a href="https://github.com/yangkf888/ahabird-studio/releases/latest"><img src="https://img.shields.io/github/v/release/yangkf888/ahabird-studio?style=flat-square&amp;label=version&amp;color=0969da" alt="最新正式版本"></a>
  <a href="https://github.com/yangkf888/ahabird-studio/releases"><img src="https://img.shields.io/github/downloads/yangkf888/ahabird-studio/total?style=flat-square&amp;color=0e9f6e" alt="所有 Release 附件的累计下载次数"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/yangkf888/ahabird-studio?style=flat-square&amp;label=license&amp;color=f97316" alt="AGPL-3.0 许可证"></a>
  <a href="docs/docker.md"><img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&amp;logo=docker&amp;logoColor=white" alt="Docker Compose 启动说明"></a>
  <a href="https://nodejs.org/zh-cn/download"><img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white" alt="下载 Node.js 24"></a>
  <a href="#联系方式"><img src="https://img.shields.io/badge/QQ-%E4%BA%A4%E6%B5%81%E7%BE%A4-12B7F5?style=flat-square&amp;logo=qq&amp;logoColor=white" alt="加入 QQ 交流群"></a>
</p>

<p align="center">
  <strong>AhaBird Studio 是灵光鸟开源个人版，一款在本机运行的 AI 创作工作台。</strong><br>
  写小说、改编漫剧、在无限画布上排分镜，也可以用商品图和参考视频制作电商内容。<br>
  <sub>A local, open-source workspace for novels, motion comics, storyboards and product videos. Run with Docker or Node.js and connect your preferred model provider.</sub>
</p>

<p align="center">
  <strong><a href="https://github.com/yangkf888/ahabird-studio/releases/latest/download/AhaBird-Studio.zip">⬇ 下载个人版便携包（推荐）</a></strong> ·
  <a href="https://github.com/yangkf888/ahabird-studio/releases/latest/download/AhaBird-Studio-source.zip">下载源码包</a> ·
  <a href="https://github.com/yangkf888/ahabird-studio/releases/latest">版本说明与校验</a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#项目实测">项目实测</a> ·
  <a href="#试做第一集">离线试做</a> ·
  <a href="#接入模型">接入模型</a> ·
  <a href="#联系方式">联系方式</a> ·
  <a href="https://ahabird.com/studio">个人版指南</a> ·
  <a href="https://ahabird.com/create">在线创作</a> ·
  <a href="https://api.ahabird.com/docs">API 文档</a>
</p>

**先试用再接模型。** 本机启动无需注册，随附的[第一集练习](#试做第一集)可以在不调用模型的情况下完成。真实生成需要自己配置模型，使用费用由服务商决定。软件许可见 [AGPL-3.0-only](LICENSE) 与 [NOTICE](NOTICE)。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/canvas-dark.webp">
    <img src="docs/screenshots/canvas-light.webp" width="100%" alt="《听潮录》无限画布。九张人物、道具和场景设定图由参考线连接，右侧 Agent 将开场拆成三个镜头。">
  </picture>
</p>

<p align="center"><sub>个人版实拍 · 《听潮录》概念画布。设定图取自灵光鸟公开灵感库，手动放入画布，右侧为演示对话。</sub></p>

## 灵光鸟的三个产品怎么选？

| 想做的事 | 从这里开始 | 使用条件 |
| --- | --- | --- |
| 自己管理项目、素材与模型 | [AhaBird Studio 开源个人版](https://ahabird.com/studio) | 下载后在本机启动。可选其他兼容服务 |
| 直接在浏览器里创作、与团队共享素材 | [灵光鸟在线版](https://ahabird.com/cloud) | 登录云端工作区，按空间权限和任务确认使用 |
| 为自己的应用接入文本、图片与视频模型 | [AhaBird API](https://api.ahabird.com/docs) | 选择协议，按密钥可用的模型与分组调用 |

[查看产品与版本](https://ahabird.com/about)。本仓库发布的是个人版。独立的在线服务不在本仓库的开源范围内，旧浏览器画布和 Studio 的项目也不会自动合并。

**项目和素材默认保存在本机。** 选择外部模型或主动上传时，选定内容会发送给服务商。默认会读取官方灵感目录，联网范围与关闭方法见[数据、备份与更新](#数据备份与更新)。

## 快速开始

**第一次使用，请选 [AhaBird-Studio.zip 便携包](https://github.com/yangkf888/ahabird-studio/releases/latest/download/AhaBird-Studio.zip)。** Windows、macOS 和 Linux 共用一个压缩包，工作台已编译好，无需手动安装项目依赖。

1. 完整解压，打开 `AhaBird-Studio` 文件夹。请勿在压缩包里直接双击。
2. 从下表选一种启动方式，安装对应软件后，双击自己系统那一列的文件。Linux 用户可直接看表下方的命令。
3. 等浏览器自动打开。若没有打开，等启动完成后访问 [本地工作台](http://127.0.0.1:17826/)。无需 API Key 就能[试做第一集](#试做第一集)。

| 启动方式（二选一） | Windows | macOS |
| --- | --- | --- |
| 安装并打开 [Docker Desktop](https://docs.docker.com/desktop/)（推荐） | `start-docker.cmd` | `启动Docker.command` |
| 安装 [Node.js 24](https://nodejs.org/zh-cn/download) | `start-studio.cmd` | `启动灵光鸟.command` |

用 Docker 首次启动需要联网，容器内已包含 FFmpeg。用 Node.js 时请保留终端窗口，视频抽帧和音轨分离需另装 FFmpeg。两种方式的作品分开保存，切换前请先[备份](docs/migration.md)。

**Linux 用户**可在解压目录运行 `node server/scripts/start.mjs --open`，或安装 Docker Engine 和 Compose 插件后运行 `docker compose up -d --build --wait`。详见 [Docker 启动说明](docs/docker.md)。个人版默认只对本机开放，请勿直接暴露到公网。

<details>
<summary><strong>开发者从源码运行</strong></summary>

安装 Node.js 24，下载并解压[源码包](https://github.com/yangkf888/ahabird-studio/releases/latest/download/AhaBird-Studio-source.zip)，在包含 `package.json` 的项目根目录执行以下命令。

```sh
npm run setup
npm run build
npm run open
```

只启动服务可用 `npm start`，按 `Ctrl+C` 停止。想换端口或指定作品目录，可执行 `npm start -- --port 17827 --data-dir "/path/to/workspace"`。

</details>

<details>
<summary><strong>查看首页实拍，找到创作、小说、漫剧和电商入口</strong></summary>

![首页输入区已填入《听潮录》的开场想法，下方是热门 Skill 和四种项目入口](docs/screenshots/home.webp)

「创作」和「电商」进入画布。「小说」和「漫剧」有各自的编辑器。只想试试连线，可以直接点左侧「新建画布」，双击空白处添加节点。

</details>

## 项目实测

以下 9 张截图来自灵光鸟线上 SaaS 的历史测试，已换用个人版导航并隐去账户信息。项目原文、画布连线和任务状态均保留。两版的操作和功能有差异，想在本机动手可以直接[试做第一集](#试做第一集)。

### 漫剧《西游怪谈》· 破庙多出一颗猴头

第一镜，破庙里有四个蒲团，旁边还空着一块干净的地。到了第二镜，梁上的女声点完师徒四人，悟空的影子旁边又多出一颗猴头。

**第 2 镜《梁上点名》 · 30 秒 · 画面原文节选**

> 悟空应“到”，女声落下“孙悟空，多一个——留下”。唐僧急翻文牒又合，四人僵住，八戒重心偏向门口。梁上始终只见暗木与影层，不露说话者。

![《西游怪谈》第 1 集分镜。夜探无灯破庙、梁上点名等镜头的画面、对白、时长与关联主体](docs/screenshots/comic.webp)

<details>
<summary><strong>展开《西游怪谈》的小说正文、13 个主体和分镜画布</strong></summary>

**小说正文**　破庙里的第五颗影子到了第三章有了回声。黑松岔口的木牌声忽然停了，木桩后又走出一个悟空，开口也喊“师父”。

![《西游怪谈》第三章《黑松岔口：第五个悟空》，左侧是章节目录，右侧是承接记忆](docs/screenshots/novel.webp)

**主体与场景**　第一集有 5 个角色、1 个场景和 7 件道具。八戒在第 3 镜丢了一只布鞋，这个细节一直跟到第 6 镜。梁上女声单独记录，只闻其声。

![唐僧、孙悟空、猪八戒、沙僧以及梁上女声的主体卡与破庙正殿的场景设定](docs/screenshots/xiyou-subjects.webp)

**应用到画布**　沿连线能看出哪些镜头共用了人物、破庙和道具。右侧保留了当时的竖屏视频预览、空节点和超时记录。

![《西游怪谈》主体图与竖屏分镜视频的引用关系](docs/screenshots/xiyou-canvas.webp)

</details>

### 电商 · 墨西哥万圣节盲盒

同一款捏捏乐，商品图要讲清四件装、尺寸和款式，视频则要让人看见手指按下去时，透明南瓜怎样变形、回弹。下面是 15 秒竖屏广告的制作画布与视频预览。

![墨西哥盲盒短片。包装与尺寸参考图、七镜脚本、视频节点及 15 秒播放预览](docs/screenshots/commerce-video.webp)

<details>
<summary><strong>展开商品套图和带货视频的三种写法</strong></summary>

**商品套图**　从白底图、包装和开箱照片出发，按墨西哥西班牙语制作主图与详情图。画布里保留了多轮结果，右侧是其中一轮停止时的进度。

![万圣节盲盒电商画布，从产品参考到款式、尺寸、包装和年龄提示](docs/screenshots/commerce-images.webp)

**带货脚本**　同一条参考视频拆成三个版本。一个保留居家开箱的六镜节奏，一个把撕封条和回弹特写提前，另一个用画外提问带出万圣节氛围。

![商品参考图、出镜视频和三版带墨西哥西班牙语口播的提示词候选](docs/screenshots/commerce-remix.webp)

</details>

<details>
<summary><strong>展开更多创作画布 · 花果山云海交锋与角色变身</strong></summary>

**花果山云海交锋**　孙悟空、二郎神和战场三张设定板，分别接到三段 30 秒的分镜方案，串起兵刃初撞、云穹追逐和终局碰撞。

![云海交锋的角色与场景设定板、分镜提示词及视频节点](docs/screenshots/battle.webp)

**角色变身**　总设定图里有角色、神兽和山景。把变身后的饕餮单独做成设定板，保留正面、背面、侧面和角甲细节，供后续镜头引用。

![角色、法术、月夜场景及补充的饕餮变身设定板](docs/screenshots/fantasy.webp)

</details>

## 试做第一集

> 沈照雪第一次见到雨往天上落，是在师父下葬后的第七天。
>
> ——《听潮录》第一章《倒着落的雨》

这句话怎么拍成 **15 秒的开场**？个人版提供一套独立的[《听潮录》练习稿](docs/examples/tingchao/)。第一镜里，衣角和剑尖各悬一滴水。衣角那滴落地，剑尖那滴却沿着剑脊爬了上去。

四份文件随源码和便携包提供，整个练习无需 API Key。

1. 在首页选 **小说 → 空白项目**，打开 **章节正文**，点「导入 TXT 或 Markdown」，选择 [01 · 倒着落的雨](docs/examples/tingchao/01-chapter.md)。点「保存版本」，再点「采用此版」。
2. 点右上角 **改编漫剧**，选中第 1 章，点「创建漫剧」。进入新项目后，在 **小说原文** 页点「采用此版」。
3. 依次打开 **正式剧本**、**主体与场景**、**分镜提示词**，分别导入 [02 · 剧本](docs/examples/tingchao/02-script.md)、[03 · 主体](docs/examples/tingchao/03-subjects.md)、[04 · 分镜](docs/examples/tingchao/04-shots.md)。每一步都要保存并采用。
4. 在 **导演设置** 中确认竖屏 `9:16`、每镜 5 秒，点 **应用到画布**。

你会得到一个包含 **10 个节点** 的分组。4 个图片节点用于人物、场景和道具，3 个分镜文本节点分别连到 3 个视频节点。此时还没有生成图片或视频。

打开最后一镜，看看沈照雪为什么在第三声敲击前就屈起了手指。如果把敲击提前半秒，她会从等一个熟悉的声音，变成被声音惊动。

## 接入模型

打开 **模型设置**，使用 [AhaBird API](https://api.ahabird.com/) 或其他兼容服务。只想让 Agent 帮忙写稿时，先配置一个对话模型就够了。内置渠道已设好根地址，无需再填 `/v1`。开发者可按[快速开始](https://api.ahabird.com/docs)区分 HTTP 和 SDK 地址，再查看[当前密钥可用的模型](https://api.ahabird.com/docs/models)。

1. **渠道**　内置 AhaBird 的地址固定为 `https://api.ahabird.com`。使用其他服务时点「新增渠道」，填写根地址即可。每把 Key 可单独建分组。
2. **分组模型**　点「拉取模型列表」或「手动添加」。点模型名称或用途标签，可展开并调整用途。
3. **调用方式**　点模型右侧的协议名称，选择用途，预览接口后点「应用」。也可以[编写脚本或导入插件](docs/call-methods.md)，在本机试跑请求和响应转换。
4. **默认模型**　为对话与写作、素材理解、图片生成、视频生成等用途分别选模型。
5. **偏好设置**　分别设置图片和视频的画幅、分辨率，以及新视频节点的时长。点「保存设置」后用于新任务。详见[创作偏好](docs/local-providers.md#创作偏好)。

<details>
<summary>查看渠道、创作偏好、协议预览与视频插件示例</summary>

![设置服务渠道和密钥分组，按用途筛选模型](docs/screenshots/channels.jpg)

![创作偏好，图片与视频分开设置](docs/screenshots/preferences.jpg)

![选择调用方式，核对实际请求路径、鉴权与素材传输](docs/screenshots/call-methods.jpg)

视频生成内置 AhaBird 和通用 Videos。其他中转站可在「调用方式 → 视频 → 异步脚本示例」中按自己的接口修改，或下载[示例插件](docs/examples/call-methods/video-demo.json)。示例使用虚构地址，试跑不会调用外部模型。

</details>

**视频理解需要单独选择支持视频输入的模型。** 看懂参考视频和生成新视频是两种能力。需要把本地文件变成外链时，可配置[中转站上传或 S3 存储](docs/local-providers.md#参考素材外链)。

第一次试用 Agent，可以把下面这段话发给它。

```text
沈照雪去还剑。满山的雨都往下落，只有剑尖的一滴水沿剑脊往上爬。
石阶下传来师父生前惯用的敲门声，前两声急，第三声迟了一拍。
她认出了这个节奏，照旧回敲两下。别让师父出镜，也不用旁白解释。
写成 15 秒的竖屏开场，拆成三镜，每镜 5 秒，标出运镜、表演和声音入点。
只写分镜，暂不生成视频。
```

提交前请核对目标服务、模型、输入和参考素材。外部服务可能按调用收费。更多设置见[模型接入指南](docs/local-providers.md)。

## 更多创作方式

| 想做什么 | 从哪里开始 |
| --- | --- |
| 画面与运镜 | 在无限画布里连接文本、图片、音频和视频，或添加 3D 导演台节点，摆放角色、调整机位并将截图送回画布。 |
| 商品内容 | 打开电商画布，放入商品参考图，选用商品主图、详情页或口播脚本相关 Skill。 |
| 自定义 Skill | 在 Skill 库搜索 491 个内置方法，或用「个人 Skill」新建、导入 Markdown 文字指令。导入不会执行脚本。 |
| 素材与任务 | 从资产库复用文件，在主体库整理人物或产品。任务中心可查看进度和历史结果。 |
| 外部助手 | 在「模型设置 → Agent 配置」中选择项目，先授予只读权限，再复制 [MCP 或 CLI 配置](docs/agents-and-cli.md)。生成申请仍需在工作台确认。 |

<details>
<summary><strong>查看 Skill 库和灵感库实拍</strong></summary>

**Skill 库**按 15 个创作方向、84 个分类整理常用方法。可以从任务出发选方法，也可以把常用的收藏起来。

![Skill 库中的漫剧创作、电商带货、商品图、视频复刻等分类](docs/screenshots/skills.webp)

**灵感库**提供可复用的图片和提示词。选中一个示例，点「用这个创作」就能把提示词带到创作区。

![灵感库中的商品图、角色道具、四格漫画与图标示例](docs/screenshots/inspiration.webp)

</details>

## 数据、备份与更新

- **作品存放在哪里？** Docker 使用命名卷 `ahabird-studio_workspace`，直接运行 Node.js 默认使用当前用户主目录下的 `.ahabird-studio`。两种方式的数据相互独立，切换前请先[备份与迁移](docs/migration.md)。
- **哪些内容会联网？** 模型请求和上传会将选定内容发往相应服务。工作台默认读取[官方灵感目录](docs/inspiration.md)，媒体按需下载并缓存。只用本地示例时，可在启动前设置 `AHABIRD_STUDIO_INSPIRATION_URL=off`。
- **重启后为什么要再填 Key？** 模型和存储密钥只在本次服务运行期间保留。可提前加密导出模型设置，密钥不随项目备份保存。
- **怎样安全更新？** 先保存作品，在「模型设置 → 本地备份」创建备份。Docker 用户还要把备份复制到卷外。取得新版后，在同一 Compose 项目下执行 `docker compose up -d --build --wait`。停止可用 `docker compose down`，**不要加 `-v`**，以免删除作品和卷内备份。

[Docker 端口与恢复说明](docs/docker.md) · [完整使用说明](使用说明.md) · [项目迁移与验收](docs/migration.md)

## 开发与贡献

完成源码安装后，在项目根目录运行以下命令。模型相关测试使用本机模拟服务。

```sh
npm run verify
npm run verify:methods
npm run skills -- "小说改编"
npm run package:local
```

`verify` 检查发布文件、服务端、工作台和 3D 导演台。`verify:methods` 逐项验证内置 Skill。打包后可在 `output/` 找到便携包、对应源码包和 SHA-256 校验文件。

提交改动前请阅读[贡献说明](CONTRIBUTING.md)。请勿提交密钥、个人工作空间、备份或包含私人内容的截图。

## 联系方式

- **邮箱**　[yangkf790@gmail.com](mailto:yangkf790@gmail.com)
- **个人 QQ**　`262268226`
- **QQ 交流群**　`1035411195`

用手机 QQ 扫描下方二维码，或搜索群号加入 AhaBird Studio 交流群。

<a href="docs/qq-group.png"><img src="docs/qq-group.png" width="272" alt="AhaBird Studio QQ 交流群二维码，点击查看原图"></a>

## 开源许可

原项目 [AhaBird Studio · 灵光鸟](https://ahabird.com/)，版权所有 © 2026 AhaBird Studio contributors。

个人版软件采用 [GNU AGPL 第 3 版](LICENSE)（`AGPL-3.0-only`），另有 [NOTICE](NOTICE) 中的署名、来源和商标条款。允许商用和收费部署。分发修改版时请保留署名和原项目链接，标明修改及日期。若用户通过网络远程与修改版交互，须向这些用户显著提供免费获取该版本完整对应源码的途径。

工作台的「关于与源码」提供当前版本的源码和许可声明。第三方组件和外部素材见[分发说明](docs/distribution.md)。本软件在适用法律允许的范围内不提供担保。

## 维护者声明

我们反对 **Anthropic 及其关联方** 使用本项目的源代码、文档、提示词、Skill 和示例来训练、微调、蒸馏或评测 Claude 及其他模型。

这份声明仅表达维护者的立场，不具有约束力，不改变 [AGPLv3](LICENSE) 和 [NOTICE](NOTICE) 载明的权利与义务。用户和贡献者仍可自由选择模型与工具，包括 Claude 和 Claude Code。

<details>
<summary>Maintainer statement in English</summary>

We oppose the use of this project's source code, documentation, prompts, Skills, and examples by Anthropic or its affiliates to train, fine-tune, distill, or evaluate Claude or other models.

This statement is non-binding. It does not change any rights or obligations under the [AGPLv3](LICENSE) or [NOTICE](NOTICE). Users and contributors remain free to choose their models and tools, including Claude and Claude Code.

</details>

## Star History

<a href="https://www.star-history.com/?repos=yangkf888%2Fahabird-studio&type=date&legend=top-left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=yangkf888/ahabird-studio&type=date&theme=dark&legend=top-left">
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=yangkf888/ahabird-studio&type=date&legend=top-left">
    <img src="https://api.star-history.com/chart?repos=yangkf888/ahabird-studio&type=date&legend=top-left" width="100%" alt="AhaBird Studio 的 GitHub Star 增长趋势图">
  </picture>
</a>
