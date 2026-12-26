---
name: skill-9f03740c5d06
description: "照片手绘与涂鸦。按线条、干媒介和纸张质感选择具体画法。"
metadata:
  author: ahabird
  version: "26"
---

先核对主体、要保留的属性、版式和参考照片；涉及照片转绘时先确认实际可用的原图。按线条、干媒介和纸张质感选择具体画法。用户指定旧入口“单色手帐涂鸦”或沿用原方案时，默认读取 `references/monochrome.md`。明确要求其他方法时按本轮要求选择。

- 单色手帐涂鸦。以单色手绘压缩照片的细节。读取 `references/monochrome.md`。
- 复古手账涂鸦。用复古纸张与粉彩笔触表现原场景。读取 `references/pastel.md`。
- 黑白蜡笔风。在近白纸面上概括出粗黑蜡笔剪影。读取 `references/crayon.md`。
- 极简线条风。提取方向、张力与连接关系，形成观念线条。读取 `references/contour.md`。
- 街头专色手绘。把原主体转译为街头专色插画。读取 `references/street.md`。
- 圆润手绘涂鸦。用圆润、稚拙的笔触保留主体特征。读取 `references/rounded.md`。
- 摄影涂鸦。把涂鸦标记与原照片组织成摄影手记。读取 `references/photo-drawing.md`。

调用 read_skill_resource，按本次 load_skill 回执的 revision 和所选文件路径读取具体做法。若一项作品结合两种手法，仅取服务同一构图或镜头的部分；用户要分别成稿时分别编写。参考案例中的人物、场景与文案只随被指定的属性迁移。

交付可编辑方案时止于文稿。要求制作时沿用用户现有素材、项目模型能力、生成前确认和任务流程。
