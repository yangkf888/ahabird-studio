---
name: skill-a3e38bcfff99
description: "变焦与环绕运镜。按轨迹选择双主体环绕、滚轴、螺旋、视差或变焦。"
metadata:
  author: ahabird
  version: "26"
---

先确定用户要运镜文稿还是成片，再核对时长、画幅、起止画面和已给素材。按轨迹选择双主体环绕、滚轴、螺旋、视差或变焦。用户指定旧入口“八字轨迹双主体环绕”或沿用原方案时，默认读取 `references/figure-eight.md`。明确要求其他方法时按本轮要求选择。

- 八字轨迹双主体环绕。让摄影机以八字路线串联双主体。读取 `references/figure-eight.md`。
- 格莱美运镜。用俯冲、闪光定格与横移慢跟表现红毯高光。读取 `references/orbit-roll.md`。
- 滚轴运镜。以同向半圈环绕在遮挡处完成场景接力。读取 `references/rolling.md`。
- 螺旋环绕镜头。沿螺旋路线围绕主体改变景别与观察高度。读取 `references/spiral.md`。
- 视差焦点接力运镜。用视差和焦点交接引导注意力。读取 `references/parallax.md`。
- 无限递归变焦运镜。用递归构图形成连续变焦的空间错觉。读取 `references/recursive.md`。
- 希区柯克变焦。配合机位移动与变焦，使主体尺度与背景透视产生反差。读取 `references/dolly-zoom.md`。

调用 read_skill_resource，按本次 load_skill 回执的 revision 和所选文件路径读取具体做法。若一项作品结合两种手法，仅取服务同一构图或镜头的部分；用户要分别成稿时分别编写。参考案例中的人物、场景与文案只随被指定的属性迁移。

交付可编辑方案时止于文稿。要求制作时沿用用户现有素材、项目模型能力、生成前确认和任务流程。
