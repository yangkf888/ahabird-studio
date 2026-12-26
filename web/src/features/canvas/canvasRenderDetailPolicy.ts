export type CanvasTextDetailActivity = Readonly<{
  selected?: boolean;
  editing?: boolean;
  focused?: boolean;
  resizing?: boolean;
  connecting?: boolean;
  expanded?: boolean;
  hasTextSelection?: boolean;
}>;

const overviewBelowFontSize = 7;
const fullAtFontSize = 8;
const positive = (value: number) => Number.isFinite(value) && value > 0;

export const isCanvasTextDetailActive = (input: CanvasTextDetailActivity) => Boolean(input.selected || input.editing || input.focused ||
  input.resizing || input.connecting || input.expanded || input.hasTextSelection);

/** The text card uses 13 CSS px. Keep unreadable bodies in overview even at
 * rest; the 7/8 px hysteresis avoids restoring the entire scene on gesture ends
 * or tiny zoom fluctuations. Active nodes opt out independently. */
export function resolveCanvasTextOverviewAtZoom(zoom: number, previousOverview = false): boolean {
  if (!positive(zoom)) return false;
  return 13 * zoom < (previousOverview ? fullAtFontSize : overviewBelowFontSize);
}

/** Tiny video nodes stay as posters until the user returns to a useful scale.
 * Separate enter/exit thresholds prevent preview churn around the boundary. */
export function resolveCanvasVideoOverviewAtZoom(zoom: number, previousOverview = false): boolean {
  if (!positive(zoom)) return false;
  return zoom < (previousOverview ? .23 : .14);
}

