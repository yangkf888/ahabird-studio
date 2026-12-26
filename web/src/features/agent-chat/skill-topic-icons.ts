import { Aperture, AudioLines, Camera, Clapperboard, Copy, Film, Image, LayoutTemplate, Megaphone,
  Mic, Package, Paintbrush, ShoppingBag, UserRound, Video, Wand2, type LucideIcon } from "lucide-react";

const icons: Record<string, LucideIcon> = {
  漫剧创作: Clapperboard, 电商带货: ShoppingBag, 商品图与详情页: Package, 视频复刻: Copy,
  广告短片: Megaphone, 口播与生活短片: Mic, 剧情与特效短片: Film, 分镜与运镜: Camera,
  视频提示词与动效: Video, 声音与音乐: AudioLines, 角色与场景: UserRound, 海报与品牌设计: LayoutTemplate,
  照片编辑: Image, 风格转绘: Paintbrush, 提示词与创作辅助: Wand2
};
export const skillTopicIcon = (title: string) => icons[title] ?? Aperture;
