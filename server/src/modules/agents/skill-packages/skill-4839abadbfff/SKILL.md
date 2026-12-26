---
name: skill-4839abadbfff
description: "照片像素化。区分复古系统窗口、像素景观、体素和美食像素图。"
metadata:
  author: ahabird
  version: "26"
---

先核对主体、要保留的属性、版式和参考照片；涉及照片转绘时先确认实际可用的原图。区分复古系统窗口、像素景观、体素和美食像素图。用户指定旧入口“窗口像素风”或沿用原方案时，默认读取 `references/crt-window.md`。明确要求其他方法时按本轮要求选择。

- 窗口像素风。把照片转为复古 CRT 窗口中的像素插画。读取 `references/crt-window.md`。
- 方块世界风。保留户外原图的空间关系，转换成立体方块场景。读取 `references/block-world.md`。
- 美食像素化。保留原场景，仅将手持饮品处理成立方像素材质。读取 `references/food.md`。
- 像素风修图。用材料拼贴感组织极简像素景观。读取 `references/landscape.md`。

调用 read_skill_resource，按本次 load_skill 回执的 revision 和所选文件路径读取具体做法。若一项作品结合两种手法，仅取服务同一构图或镜头的部分；用户要分别成稿时分别编写。参考案例中的人物、场景与文案只随被指定的属性迁移。

交付可编辑方案时止于文稿。要求制作时沿用用户现有素材、项目模型能力、生成前确认和任务流程。
