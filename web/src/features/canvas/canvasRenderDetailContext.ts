import { createContext } from "react";

/** A readability request, including idle views. Stage publishes only threshold
 * crossings; live viewport coordinates stay out and active nodes opt out. */
export const CanvasTextOverviewContext = createContext(false);
