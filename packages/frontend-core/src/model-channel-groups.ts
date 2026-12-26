import { validDisplayTags } from "./model-display-tags";

export type ModelChannelGroup = Readonly<{
  id: string;
  name: string;
  color: string;
  /** Zero lets the picker allocate columns from the model count. */
  columns: number;
  members: readonly string[];
  tags?: readonly string[];
}>;

export type ModelChannelSection = Pick<ModelChannelGroup, "id" | "name" | "color" | "columns" | "tags"> & { order: number };

const cleanText = (input: unknown, max: number): input is string =>
  typeof input === "string" && input.trim() === input && input.length > 0 && input.length <= max &&
  !Array.from(input).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

export function validChannelGroups(input: unknown, acceptsMember: (member: string) => boolean): input is readonly ModelChannelGroup[] {
  if (!Array.isArray(input) || input.length > 100) return false;
  const ids = new Set<string>(), members = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const g = raw as Record<string, unknown>;
    if (Object.keys(g).length !== (Object.hasOwn(g, "tags") ? 6 : 5) ||
      (Object.hasOwn(g, "tags") && !validDisplayTags(g.tags)) || !cleanText(g.id, 64) || !/^[a-zA-Z0-9_-]+$/.test(g.id) || ids.has(g.id) ||
      !cleanText(g.name, 48) || typeof g.color !== "string" || !/^#[a-f0-9]{6}$/i.test(g.color) ||
      typeof g.columns !== "number" || !Number.isInteger(g.columns) || g.columns < 0 || g.columns > 4 ||
      !Array.isArray(g.members) || g.members.length > 10000) return false;
    ids.add(g.id);
    for (const member of g.members) {
      if (!cleanText(member, 264) || members.has(member) || !acceptsMember(member)) return false;
      members.add(member);
    }
  }
  return true;
}
