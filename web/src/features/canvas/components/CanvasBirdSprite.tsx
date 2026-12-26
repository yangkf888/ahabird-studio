import { memo, useState } from "react";
import { publicAsset } from "../../../lib/assets";

const layers = [
  { name: "wing-left", file: "lingguang-bird-wing-left.webp", bit: 1 },
  { name: "body", file: "lingguang-bird-body.webp", bit: 2 },
  { name: "wing-right", file: "lingguang-bird-wing-right.webp", bit: 4 },
  { name: "eyes", file: "lingguang-bird-blink.webp", bit: 8 }
] as const;

/** Registered raster layers keep the approved character stable while its wings and eyes move. */
export const CanvasBirdSprite = memo(function CanvasBirdSprite() {
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);
  return <span className="canvas-bird-rig" data-ready={loaded === 15 && !failed} aria-hidden="true">
    <img className="canvas-bird-rig__fallback" src={publicAsset("brand/lingguang-bird-agent.webp")}
      width={104} height={104} alt="" draggable={false} decoding="async" />
    <span className="canvas-bird-rig__layers">
      {layers.map(layer => <img key={layer.name} className={`canvas-bird-rig__${layer.name}`}
        data-bird-layer={layer.name} src={publicAsset(`brand/${layer.file}`)} width={104} height={104}
        alt="" draggable={false} decoding="async"
        onLoad={() => setLoaded(current => current | layer.bit)} onError={() => setFailed(true)} />)}
    </span>
  </span>;
});
