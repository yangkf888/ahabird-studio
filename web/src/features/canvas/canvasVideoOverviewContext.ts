import { createContext } from "react";

/** Stage owns the zoom band so newly visible video nodes inherit its history. */
export const CanvasVideoOverviewContext = createContext<boolean | null>(null);
