import { LoaderCircle } from "lucide-react";
import { localizeTaskFailureMessage, taskFailureMessage } from "../../tasks/task-failure";
import type { NodeProps } from "@xyflow/react";
import type { CanvasNode } from "../types";
import { CanvasNodeTitle } from "../components/CanvasNodeTitle";
import defaultCanvasCatalog from "../../../localization/catalogs/zh-CN/canvas";
import { useCatalog } from "../../../localization/useCatalog";

export function CanvasTaskNode({ id, data, selected }: NodeProps<CanvasNode>) {
  const catalog = useCatalog("canvas") || defaultCanvasCatalog;
  return (
    <article className={`canvas-node canvas-node--task${selected ? " canvas-node--selected" : ""}`}>
      <div className="canvas-node__type">{catalog.nodeKinds.task.label}</div>
      <div className="canvas-node__icon">
        <LoaderCircle size={20} />
      </div>
      <h3><CanvasNodeTitle nodeId={id} data={data} /></h3>
      <p>{data.status || "queued"}</p>
      {data.status === "failed" ? <p role="alert" className="canvas-node__prompt--error">{
        localizeTaskFailureMessage(String(data.errorMessage || "")) ||
        (data.errorMessage) || taskFailureMessage(undefined)
      }</p> : null}
    </article>
  );
}
