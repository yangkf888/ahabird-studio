---
name: video-transition
description: "镜头转场。选择动作匹配、遮挡、天气、食物或道具衔接。"
metadata:
  author: ahabird
  version: "26"
---

先确定用户要运镜文稿还是成片，再核对时长、画幅、起止画面和已给素材。选择动作匹配、遮挡、天气、食物或道具衔接。用户指定旧入口“转场与衔接”或沿用原方案时，默认读取 `references/transition.md`。明确要求其他方法时按本轮要求选择。

- 转场与衔接。给出两镜的起点、终点和视觉对应关系。读取 `references/transition.md`。
- 昆汀后备箱转场。用箱盖遮黑与异地开盖完成匹配剪辑。读取 `references/trunk.md`。
- 美食飞溅转场成片。用食品飞溅与悬浮的视觉变化衔接画面。读取 `references/food.md`。
- 天气转场skill。以同一持伞人物的动作衔接不同天气。读取 `references/weather.md`。
- 运镜轨迹匹配转场。在两场景间匹配相机路线、锚点和动势。读取 `references/motion-match.md`。
- 遮挡转场一镜到底。利用近景遮挡隐藏两段镜头的接力。读取 `references/occlusion.md`。

调用 read_skill_resource，按本次 load_skill 回执的 revision 和所选文件路径读取具体做法。若一项作品结合两种手法，仅取服务同一构图或镜头的部分；用户要分别成稿时分别编写。参考案例中的人物、场景与文案只随被指定的属性迁移。

交付可编辑方案时止于文稿。要求制作时沿用用户现有素材、项目模型能力、生成前确认和任务流程。
