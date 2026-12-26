---
name: image-concept-typography-poster
description: "字体与字形海报。选择概念字体、建筑字形、巨型字、促销立体字或字形蒙版。"
metadata:
  author: ahabird
  version: "26"
---

先核对主体、要保留的属性、版式和参考照片；涉及照片转绘时先确认实际可用的原图。选择概念字体、建筑字形、巨型字、促销立体字或字形蒙版。用户指定旧入口“概念字体海报”或沿用原方案时，默认读取 `references/concept.md`。明确要求其他方法时按本轮要求选择。

- 电商促销3D立体字直出生成器。为促销标题制作立体字与黑底商业海报。读取 `references/promotion.md`。
- 概念字体海报。用一个视觉隐喻表达标题含义。读取 `references/concept.md`。
- 建筑字体图形装置。将建筑与照片形态组织成字形装置。读取 `references/architecture.md`。
- 巨型字体。让巨型字与摄影拼贴、档案纸张构成画面。读取 `references/large-type.md`。
- 字形蒙版。把字形作为图像蒙版，保持标题可读。读取 `references/mask.md`。

调用 read_skill_resource，按本次 load_skill 回执的 revision 和所选文件路径读取具体做法。若一项作品结合两种手法，仅取服务同一构图或镜头的部分；用户要分别成稿时分别编写。参考案例中的人物、场景与文案只随被指定的属性迁移。

交付可编辑方案时止于文稿。要求制作时沿用用户现有素材、项目模型能力、生成前确认和任务流程。
