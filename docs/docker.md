# Docker 一键启动

个人版在你自己的电脑上运行。一个容器包含工作台、导演台、Node.js、SQLite 和 FFmpeg。不用配置数据库或提供 API Key 就能先写稿、建画布和整理素材。

## 第一次启动

1. 安装并启动 [Docker Desktop](https://docs.docker.com/desktop/)。Linux 也可用 [Docker Engine](https://docs.docker.com/engine/install/) 和 [Compose 插件](https://docs.docker.com/compose/install/linux/)。建议使用 Docker Engine 28 或更新版本，以及支持 `--wait` 的 Compose。
2. 完整解压便携包或源码包，进入包含 `compose.yaml` 的目录。Mac 双击 `启动Docker.command`，Windows 双击 `start-docker.cmd`。也可以打开终端，执行这一条命令。

   ```sh
   docker compose up -d --build --wait
   ```

3. 打开 [http://127.0.0.1:17826/](http://127.0.0.1:17826/)。双击脚本会在服务就绪时自动打开浏览器。首次启动需要联网下载基础镜像和 FFmpeg。便携包已编译好，源码版还会安装构建依赖。

### 更换端口

如果电脑上已经开着原生版，或端口被其他程序占用，在 `compose.yaml` 同级新建名为 `.env` 的纯文本文件，写入下面这一行，然后重新启动。

```dotenv
AHABIRD_STUDIO_PORT=17827
```

访问 [http://127.0.0.1:17827/](http://127.0.0.1:17827/)。也可以使用其他空闲端口，范围为 1024 至 65535。只改这个变量，Compose 会同步修改映射、服务监听和健康检查。端口变化后，浏览器偏好和草稿会按新地址区分。

## 数据与访问

- 默认项目和容器名为 `ahabird-studio`，工作空间在命名卷 `ahabird-studio_workspace` 的 `.ahabird-studio` 子目录。使用同一个 Docker 引擎、同一个 Compose 项目名更新时会复用已有卷。与直接启动 Node.js 的工作空间相互独立，已有作品可按下文用备份迁移。
- 本机端口仅发布到 `127.0.0.1`。个人版没有公网登录保护。请勿把端口改成对外发布、接入公共反向代理或把不可信的容器接到本项目网络。[Docker 端口发布说明](https://docs.docker.com/engine/network/port-publishing/)列出了旧版 Docker 的本机绑定限制。
- 在「模型设置」中配置渠道。API Key 和对象存储密钥只在运行期间保留，重启后需要重新填写或导入自行保存的加密设置。不要将密钥写入 Dockerfile、Compose 文件或 `.env`。服务地址中的 `127.0.0.1` 指容器自身，模型只监听宿主机回环地址时，建议使用原生启动方式。
- [官方灵感库](inspiration.md)按需读取和缓存，不会自动上传。若要关闭在线灵感，在 `.env` 中加入 `AHABIRD_STUDIO_INSPIRATION_URL=off` 后重新执行启动命令。
- [Agent、MCP 与 CLI](agents-and-cli.md) 默认关闭外部连接。授权后可直接复制设置页的 Docker 命令。标准输入输出客户端需要能在宿主机调用 Docker，HTTP 客户端可使用设置页提供的本机地址和临时令牌。

## 停止与更新

先保存编辑并等待任务结束。以下命令在 `compose.yaml` 所在目录执行。

| 操作 | 命令 |
| --- | --- |
| 查看健康状态 | `docker compose ps` |
| 查看最近启动信息 | `docker compose logs --tail 80 studio` |
| 停止，保留容器 | `docker compose stop` |
| 重新运行已停止的容器 | `docker compose start` |
| 移除容器，保留数据卷 | `docker compose down` |
| 取得新版本后重建 | `docker compose up -d --build --wait` |

**不要执行 `docker compose down -v` 或删除工作空间卷。** [Docker 的 `-v` 选项](https://docs.docker.com/reference/cli/docker/compose/down/)会移除声明的命名卷，包括卷内的作品和备份。重装 Docker、换电脑或升级之前，请先保存一份卷外备份。换目录时把你使用的 `.env` 配置一并带过去。

## 备份与恢复

在「模型设置 → 本地备份」创建备份。完成后复制界面显示的 `docker cp` 命令，在希望存放备份的电脑目录执行。备份文件夹应包含 `manifest.json`、`studio.sqlite` 和 `media/`。备份含个人作品，请放在源码目录外。若从原生版迁移，直接使用原生版生成的完整备份文件夹。

恢复时使用一个**未用过的 Compose 项目名**。将命令中的 `/path/to/backup` 换成上面那一份备份文件夹的绝对路径。Windows 可使用含盘符的绝对路径。备份只读挂载，已存在的工作空间会拒绝覆盖。

```sh
docker compose -p studio-restored run --rm --build --no-deps -v "/path/to/backup:/backup:ro" studio node server/scripts/backup.mjs --restore /backup --data-dir /data/.ahabird-studio
```

看到恢复成功后，在 `.env` 中设置下面两行。第二行使用空闲端口，方便与原项目对照。

```dotenv
COMPOSE_PROJECT_NAME=studio-restored
AHABIRD_STUDIO_PORT=17827
```

再次运行启动命令，检查新工作空间里的项目和媒体。后续继续使用这个项目名即可。恢复前的卷仍然保留，改回原配置可重新打开。若曾连接外部助手，请重新授权并复制新配置。
