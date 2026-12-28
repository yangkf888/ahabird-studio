# 参与 AhaBird Studio

欢迎提交个人版的修复和改进。请说明改动、使用场景和验证结果。

## 贡献许可

- 仅提交你有权按本项目许可贡献的内容。原创贡献按 [AGPLv3 第 3 版](LICENSE)（仅限该版本）及 [NOTICE](NOTICE) 中适用的第 7 条附加条款提供。贡献者保留自己的著作权。
- 合入个人版不会自动授予将该贡献改为闭源许可的权利。若另一个版本需要超出上述许可的使用权，须另行取得相应授权。
- 引入第三方代码、Skill、示例、图像或字体时，请注明来源与许可，并保留必要声明。使用受限或许可不明的材料请勿随代码提交。

## 验证与发布

使用临时工作空间和本机模拟服务验证。不要提交凭据、私人项目、日志和含个人信息的截图。

```sh
npm run setup
npm run verify
npm run verify:methods
npm run package:local
```

分发修改版时，请说明修改内容和日期，保留法律声明并提供与实际运行版本一致的对应源码。构建和验收步骤见[分发说明](docs/distribution.md)。

## 官方仓库与版本说明

官方仓库发布个人版。维护仓库资料时请核对 [Studio 个人版指南](https://ahabird.com/studio) 已正常显示个人版内容，再设置 Website。在线服务、个人工作空间和外部灵感作品各有适用范围，见[分发说明](docs/distribution.md)。

- **About**　AhaBird Studio 是灵光鸟开源个人版。本机写小说、改编漫剧、用无限画布排分镜，也能制作电商内容。支持 Docker、Node.js 和自选模型服务。
- **Topics**　`storyboard`、`infinite-canvas`、`ai-comics`、`novel-writing`、`ai-video`、`image-generation`、`self-hosted`、`docker`、`byok`。

每次发布请按以下顺序写 Release，链接到新标签中的说明，避免新版本替换旧版证据。

1. 写明版本、实际改动和验证环境。将便携包、对应源码包和校验文件配对，保留本版本的稳定下载路径。
2. 说明启动条件、升级前备份、已知限制与恢复方法，检查压缩包中的四份《听潮录》示例。
3. 说明不接模型能完成的步骤、外部调用和费用。若列出技能数，使用本次验证输出的公开方法数量。
4. 标注图像和视频的来源，区分个人版实拍、演示对话和在线版历史案例。仅使用可公开的材料。
5. 末尾附上[个人版指南](https://ahabird.com/studio)、[在线创作](https://ahabird.com/create)、[可选模型服务](https://api.ahabird.com/docs)与该标签下的 LICENSE、NOTICE 链接。
