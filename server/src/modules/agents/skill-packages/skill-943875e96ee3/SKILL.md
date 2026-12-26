---
name: skill-943875e96ee3
description: "纸艺与布艺转绘。用剪纸、手缝、刺绣或揭纸表现照片的主体。"
metadata:
  author: ahabird
  version: "26"
---

先核对主体、要保留的属性、版式和参考照片；涉及照片转绘时先确认实际可用的原图。用剪纸、手缝、刺绣或揭纸表现照片的主体。用户指定旧入口“粗粝剪纸”或沿用原方案时，默认读取 `references/rough-paper.md`。明确要求其他方法时按本轮要求选择。

- 粗粝剪纸。将主体提炼为带粗边的小幅剪纸。读取 `references/rough-paper.md`。
- 复古现代剪纸。用复古色块与现代主义剪纸拼贴重组原图。读取 `references/modern-paper.md`。
- 手缝布艺。保留人物或物件身份，增加手缝布料质感。读取 `references/fabric.md`。
- 中式刺绣美学。围绕一个主体设计丝线方向与刺绣反光。读取 `references/embroidery.md`。
- 中央揭纸风景。从中央纵向揭开的纸面呈现分层风景。读取 `references/torn-paper.md`。

调用 read_skill_resource，按本次 load_skill 回执的 revision 和所选文件路径读取具体做法。若一项作品结合两种手法，仅取服务同一构图或镜头的部分；用户要分别成稿时分别编写。参考案例中的人物、场景与文案只随被指定的属性迁移。

交付可编辑方案时止于文稿。要求制作时沿用用户现有素材、项目模型能力、生成前确认和任务流程。
