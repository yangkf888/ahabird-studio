export type MentionRect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
export type MentionViewport = { left: number; top: number; width: number; height: number };
export type MentionPanelPosition = { left: number; top: number; width: number; maxHeight: number };

const MARGIN = 8;
const GAP = 4;
const clamp = (value: number, minimum: number, maximum: number) => Math.max(minimum, Math.min(value, Math.max(minimum, maximum)));
const overlaps = (panel: MentionPanelPosition, height: number, rect: MentionRect) =>
  panel.left < rect.right && panel.left + panel.width > rect.left && panel.top < rect.bottom && panel.top + height > rect.top;

export function placePromptMentionMenu(anchor: MentionRect, height: number, viewport: MentionViewport,
  avoid: readonly MentionRect[] = []): MentionPanelPosition {
  const width = Math.min(200, Math.max(1, viewport.width - MARGIN * 2));
  const bottom = viewport.top + viewport.height - MARGIN;
  const right = viewport.left + viewport.width - MARGIN;
  const below = Math.max(1, bottom - anchor.bottom - GAP);
  const above = Math.max(1, anchor.top - viewport.top - MARGIN - GAP);
  const down = below >= height || below >= above;
  const maxHeight = Math.min(down ? below : above, Math.max(1, viewport.height - MARGIN * 2));
  const actualHeight = Math.min(height, maxHeight);
  const position = { left: clamp(anchor.left, viewport.left + MARGIN, right - width),
    top: clamp(down ? anchor.bottom + GAP : anchor.top - actualHeight - GAP, viewport.top + MARGIN, bottom - actualHeight),
    width, maxHeight };
  for (const rect of avoid) {
    if (!overlaps(position, actualHeight, rect)) continue;
    const candidates = [
      { ...position, left: rect.left - width - GAP },
      { ...position, left: rect.right + GAP },
      { ...position, top: rect.bottom + GAP },
      { ...position, top: rect.top - actualHeight - GAP }
    ];
    const safe = candidates.find(candidate => candidate.left >= viewport.left + MARGIN && candidate.left + width <= right &&
      candidate.top >= viewport.top + MARGIN && candidate.top + actualHeight <= bottom &&
      avoid.every(item => !overlaps(candidate, actualHeight, item)));
    if (safe) return safe;
  }
  if (avoid.some(rect => overlaps(position, actualHeight, rect))) {
    // A narrow viewport may have no room to move the full panel. Keep the trigger visible
    // and use a shorter scrollable section on the chosen side instead of covering a control.
    const regionTop = down ? Math.max(viewport.top + MARGIN, anchor.bottom + GAP) : viewport.top + MARGIN;
    const regionBottom = down ? bottom : Math.min(bottom, anchor.top - GAP);
    const blockers = avoid.filter(rect => position.left < rect.right && position.left + width > rect.left);
    const shorter = [position.top, ...blockers.map(rect => rect.bottom + GAP)]
      .filter(top => top >= regionTop && top < regionBottom)
      .map(top => {
        let available = Math.min(maxHeight, regionBottom - top);
        for (const rect of blockers) {
          if (top >= rect.top - GAP && top < rect.bottom + GAP) available = 0;
          else if (rect.top >= top) available = Math.min(available, rect.top - GAP - top);
        }
        return { ...position, top, maxHeight: available };
      })
      .filter(candidate => candidate.maxHeight > 0 && avoid.every(rect => !overlaps(candidate, Math.min(height, candidate.maxHeight), rect)))
      .sort((a, b) => Math.min(height, b.maxHeight) - Math.min(height, a.maxHeight) ||
        Math.abs(a.top - position.top) - Math.abs(b.top - position.top))[0];
    if (shorter) return shorter;
  }
  return position;
}

export function placePromptMentionSubmenu(parent: MentionRect, row: MentionRect, height: number,
  viewport: MentionViewport): MentionPanelPosition {
  const width = Math.min(200, Math.max(1, viewport.width - MARGIN * 2));
  const maxHeight = Math.max(1, viewport.height - MARGIN * 2);
  const right = parent.right + GAP;
  const left = right + width <= viewport.left + viewport.width - MARGIN ? right : parent.left - width - GAP;
  return { left: clamp(left, viewport.left + MARGIN, viewport.left + viewport.width - MARGIN - width),
    top: clamp(row.top, viewport.top + MARGIN, viewport.top + viewport.height - MARGIN - Math.min(height, maxHeight)),
    width, maxHeight };
}
