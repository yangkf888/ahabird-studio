import { CheckCircle2, FileVideo, Image } from "lucide-react";
import type { NodeProps } from "@xyflow/react";
import type { CanvasNode } from "../types";
import { CanvasNodeTitle } from "../components/CanvasNodeTitle";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export function CanvasOutputNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  const Icon = data.mediaType === "video" ? FileVideo : Image;

  return (
    <article className={`canvas-node canvas-node--output${selected ? " canvas-node--selected" : ""}`}>
      <div className="canvas-node__type">{catalog.nodeKinds.output.label}</div>
      <div className="canvas-node__media">
        {data.mediaType === "image" && data.mediaUrl ? <img src={data.mediaUrl} alt="" /> : <Icon size={24} />}
      </div>
      <h3><CanvasNodeTitle nodeId={id} data={data} /></h3>
      <p>
        <CheckCircle2 size={14} />
        Ready
      </p>
    </article>
  );
}
