export type VideoCameraMotionId =
  | "fixed"
  | "follow"
  | "spiral-rise"
  | "spiral-descend"
  | "tilt-up"
  | "tilt-down"
  | "pan-left"
  | "pan-right"
  | "pedestal-up"
  | "pedestal-down"
  | "truck-left"
  | "truck-right"
  | "dolly-in"
  | "dolly-out"
  | "zoom-in"
  | "zoom-out"
  | "dolly-zoom"
  | "orbit"
  | "roll"
  | "pov"
  | "drone"
  | "high-aerial"
  | "handheld";

export type VideoCameraMotionLocale = "zh-CN";
export type VideoCameraMotionCategory = "common" | "direction" | "dynamic";

export type VideoCameraMotion = {
  id: VideoCameraMotionId;
  category: VideoCameraMotionCategory;
  label: Record<VideoCameraMotionLocale, string>;
  description: Record<VideoCameraMotionLocale, string>;
  token: Record<VideoCameraMotionLocale, string>;
};

export const VIDEO_CAMERA_MOTIONS: readonly VideoCameraMotion[] = [
  {
    id: "fixed",
    category: "common",
    label: { "zh-CN": "固定镜头", },
    description: { "zh-CN": "机位与画面保持不动。", },
    token: { "zh-CN": "【运镜：固定镜头】", }
  },
  {
    id: "follow",
    category: "common",
    label: { "zh-CN": "跟随拍摄", },
    description: { "zh-CN": "跟随主体同步移动。", },
    token: { "zh-CN": "【运镜：跟随拍摄】", }
  },
  {
    id: "dolly-in",
    category: "common",
    label: { "zh-CN": "镜头前推", },
    description: { "zh-CN": "机位向前，产生空间视差。", },
    token: { "zh-CN": "【运镜：镜头前推】", }
  },
  {
    id: "dolly-out",
    category: "common",
    label: { "zh-CN": "镜头后移", },
    description: { "zh-CN": "机位后退，逐步交代环境。", },
    token: { "zh-CN": "【运镜：镜头后移】", }
  },
  {
    id: "zoom-in",
    category: "common",
    label: { "zh-CN": "变焦推进", },
    description: { "zh-CN": "机位不动，收紧取景范围。", },
    token: { "zh-CN": "【运镜：变焦推进】", }
  },
  {
    id: "zoom-out",
    category: "common",
    label: { "zh-CN": "变焦拉远", },
    description: { "zh-CN": "机位不动，扩大取景范围。", },
    token: { "zh-CN": "【运镜：变焦拉远】", }
  },
  {
    id: "dolly-zoom",
    category: "common",
    label: { "zh-CN": "希区柯克变焦", },
    description: { "zh-CN": "主体大小不变，背景透视伸缩。", },
    token: { "zh-CN": "【运镜：希区柯克变焦（Dolly Zoom）】", }
  },
  {
    id: "orbit",
    category: "common",
    label: { "zh-CN": "环绕拍摄", },
    description: { "zh-CN": "围绕主体平稳移动。", },
    token: { "zh-CN": "【运镜：环绕拍摄】", }
  },
  {
    id: "tilt-up",
    category: "direction",
    label: { "zh-CN": "镜头上摇", },
    description: { "zh-CN": "机位固定，视线向上转动。", },
    token: { "zh-CN": "【运镜：镜头上摇】", }
  },
  {
    id: "tilt-down",
    category: "direction",
    label: { "zh-CN": "镜头下摇", },
    description: { "zh-CN": "机位固定，视线向下转动。", },
    token: { "zh-CN": "【运镜：镜头下摇】", }
  },
  {
    id: "pan-left",
    category: "direction",
    label: { "zh-CN": "镜头左摇", },
    description: { "zh-CN": "机位固定，视线水平向左。", },
    token: { "zh-CN": "【运镜：镜头左摇】", }
  },
  {
    id: "pan-right",
    category: "direction",
    label: { "zh-CN": "镜头右摇", },
    description: { "zh-CN": "机位固定，视线水平向右。", },
    token: { "zh-CN": "【运镜：镜头右摇】", }
  },
  {
    id: "pedestal-up",
    category: "direction",
    label: { "zh-CN": "镜头上升", },
    description: { "zh-CN": "机位整体垂直上升。", },
    token: { "zh-CN": "【运镜：镜头上升】", }
  },
  {
    id: "pedestal-down",
    category: "direction",
    label: { "zh-CN": "镜头下降", },
    description: { "zh-CN": "机位整体垂直下降。", },
    token: { "zh-CN": "【运镜：镜头下降】", }
  },
  {
    id: "truck-left",
    category: "direction",
    label: { "zh-CN": "镜头左移", },
    description: { "zh-CN": "机位整体水平向左。", },
    token: { "zh-CN": "【运镜：镜头左移】", }
  },
  {
    id: "truck-right",
    category: "direction",
    label: { "zh-CN": "镜头右移", },
    description: { "zh-CN": "机位整体水平向右。", },
    token: { "zh-CN": "【运镜：镜头右移】", }
  },
  {
    id: "spiral-rise",
    category: "dynamic",
    label: { "zh-CN": "盘旋抬升", },
    description: { "zh-CN": "环绕主体并持续升高。", },
    token: { "zh-CN": "【运镜：盘旋抬升】", }
  },
  {
    id: "spiral-descend",
    category: "dynamic",
    label: { "zh-CN": "盘旋下降", },
    description: { "zh-CN": "环绕主体并持续降低。", },
    token: { "zh-CN": "【运镜：盘旋下降】", }
  },
  {
    id: "roll",
    category: "dynamic",
    label: { "zh-CN": "滚筒旋转", },
    description: { "zh-CN": "画面绕镜头轴心旋转。", },
    token: { "zh-CN": "【运镜：滚筒旋转】", }
  },
  {
    id: "pov",
    category: "dynamic",
    label: { "zh-CN": "第一视角", },
    description: { "zh-CN": "模拟角色亲眼所见的移动。", },
    token: { "zh-CN": "【运镜：第一视角】", }
  },
  {
    id: "drone",
    category: "dynamic",
    label: { "zh-CN": "无人机", },
    description: { "zh-CN": "低空灵活穿行与掠过。", },
    token: { "zh-CN": "【运镜：无人机】", }
  },
  {
    id: "high-aerial",
    category: "dynamic",
    label: { "zh-CN": "高空航拍", },
    description: { "zh-CN": "高空俯瞰，交代大环境。", },
    token: { "zh-CN": "【运镜：高空航拍】", }
  },
  {
    id: "handheld",
    category: "dynamic",
    label: { "zh-CN": "手持拍摄", },
    description: { "zh-CN": "加入自然的操作员晃动。", },
    token: { "zh-CN": "【运镜：手持拍摄】", }
  }
];
