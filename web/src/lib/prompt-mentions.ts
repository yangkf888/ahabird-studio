export type PromptMentionSuggestion = {
  id: string;
  value: string;
  /** Saved aliases use the same media identity without duplicating menu choices. */
  aliases?: string[];
  label: string;
  description?: string;
  previewUrl?: string;
  mediaType?: "image" | "video" | "audio";
  group?: string;
  groupLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  action?: "subject-library";
};

export type PromptMentionCommitContext = { value: string; query: PromptMentionQuery; maxLength?: number };
export type PromptMentionCommit = { suggestion: PromptMentionSuggestion; nextValue: string; nextSelectionStart: number };
/** The owner commits references and prompt together, after the editor's stale-selection checks. */
export type PromptMentionTransaction = {
  commit: (context: PromptMentionCommitContext) => PromptMentionCommit | { error: string } | null;
};
export type PromptMentionSelection = PromptMentionSuggestion | PromptMentionTransaction;
export type PromptMentionSelectHandler = (suggestion: PromptMentionSuggestion) =>
  PromptMentionSelection | null | Promise<PromptMentionSelection | null>;

export type PromptMentionQuery = {
  rangeStart: number;
  rangeEnd: number;
  query: string;
};

export function resolvePromptMentionQuery(
  value: string,
  selectionStart: number | null | undefined
): PromptMentionQuery | null {
  if (selectionStart == null || selectionStart < 0) {
    return null;
  }
  const beforeCursor = String(value || "").slice(0, selectionStart);
  const triggerIndex = beforeCursor.lastIndexOf("@");
  if (triggerIndex < 0) {
    return null;
  }
  const candidate = beforeCursor.slice(triggerIndex + 1);
  if (/\s/.test(candidate)) {
    return null;
  }
  return {
    rangeStart: triggerIndex,
    rangeEnd: selectionStart,
    query: candidate
  };
}

export function filterPromptMentionSuggestions(
  suggestions: PromptMentionSuggestion[],
  query: string
): PromptMentionSuggestion[] {
  const normalizedQuery = String(query || "").trim().toLowerCase();
  if (!normalizedQuery) {
    return suggestions;
  }
  return suggestions.filter((item) => {
    const label = String(item.label || "").toLowerCase();
    const value = String(item.value || "").toLowerCase();
    const description = String(item.description || "").toLowerCase();
    return label.includes(normalizedQuery) || value.includes(normalizedQuery) || description.includes(normalizedQuery);
  });
}

export function applyPromptMentionSuggestion(
  value: string,
  mentionQuery: PromptMentionQuery,
  suggestion: PromptMentionSuggestion
): {
  nextValue: string;
  nextSelectionStart: number;
} {
  const prefix = value.slice(0, mentionQuery.rangeStart);
  const suffix = value.slice(mentionQuery.rangeEnd);
  const insertion =
    suffix.startsWith(" ") || suffix.startsWith("\n")
      ? suggestion.value
      : `${suggestion.value} `;
  const nextValue = `${prefix}${insertion}${suffix}`;
  return {
    nextValue,
    nextSelectionStart: prefix.length + insertion.length
  };
}
