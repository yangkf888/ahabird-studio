import { Sparkles } from "lucide-react";
import { localizeTaskFailureMessage, taskFailureMessage } from "../../tasks/task-failure";
import type { NodeProps } from "@xyflow/react";
import { CanvasNodePromptAnchor } from "../components/CanvasPromptComposerAnchor";
import type { CanvasNode } from "../types";
import { CanvasNodeTitle } from "../components/CanvasNodeTitle";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export function CanvasGenerationNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  return (
    <div className="canvas-node-stack">
      <article className={`canvas-node canvas-node--generation${selected ? " canvas-node--selected" : ""}`}>
        <div className="canvas-node__type">{catalog.nodeKinds.generation.label}</div>
        <div className="canvas-node__icon">
          <Sparkles size={20} />
        </div>
        <h3><CanvasNodeTitle nodeId={id} data={data} /></h3>
        <p>{data.prompt || "Image / video task"}</p>
        {data.status === "failed" ? <p role="alert" className="canvas-node__prompt--error">{
          localizeTaskFailureMessage(String(data.errorMessage || "")) ||
          (data.errorMessage) || taskFailureMessage(undefined)
        }</p> : null}
      </article>
      <CanvasNodePromptAnchor nodeId={id} data={data} selected={selected} />
    </div>
  );
}
