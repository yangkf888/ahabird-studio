import { createContext } from "react";
import type { createCanvasVideoPrewarm } from "./canvasVideoPrewarm";

export const CanvasVideoPrewarmContext = createContext<ReturnType<typeof createCanvasVideoPrewarm> | null>(null);
