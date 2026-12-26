export type ModelTagFields = {
  channelLabel?: string | null;
  capabilityTags?: readonly string[];
};

// Existing models can have 32 capability tags plus a separate channel label.
export const maxDisplayTags = 33;
export const maxDisplayTagLength = 64;
export function validDisplayTags(value: unknown): value is readonly string[] {
  if (!Array.isArray(value) || value.length > maxDisplayTags || new Set(value).size !== value.length) return false;
  for (const tag of value) {
    if (typeof tag !== "string" || !tag || tag.trim() !== tag || tag.length > maxDisplayTagLength ||
      Array.from(tag).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return false;
  }
  return true;
}

export function modelDisplayTags(item?: ModelTagFields | null): readonly string[] {
  return [...new Set([item?.channelLabel, ...(item?.capabilityTags || [])].map(tag => tag?.trim()).filter((tag): tag is string => Boolean(tag)))];
}

// Persist a single ordered list. Only a full 33-tag legacy list needs both wire slots.
export function modelTagFields(tags: readonly string[]) {
  return tags.length === maxDisplayTags
    ? { channelLabel: tags[0], capabilityTags: tags.slice(1) }
    : { channelLabel: null, capabilityTags: tags };
}
