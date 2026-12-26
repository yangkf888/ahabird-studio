import {apiRequest} from "../../lib/api";
import {mediaPath} from "../assets/api";
type V2SubjectLibraryType = "character" | "scene" | "prop" | "voice" | "other";
type V2SubjectLibraryItem = { id:string;name:string;type:V2SubjectLibraryType;assetId:string;mediaType:SubjectMediaKind;
  source:"asset"|"local"|"storyboard";description:string;prompt:string;tags:string[];voiceAssetId?:string|null;isFavorite:boolean;stateVersion:number;isMine:boolean}
export type SubjectCategory = V2SubjectLibraryType;
export type SubjectMediaKind = "image" | "video" | "audio";
export type SubjectAssetSource = Readonly<{
  assetId: string;
  name: string;
  mediaKind: SubjectMediaKind | "text";
  previewUrl?: string;
}>;
export type SubjectLibraryItem = Readonly<V2SubjectLibraryItem & {
  category: SubjectCategory;
  mediaKind: SubjectMediaKind | null;
  previewUrl: string | null;
  previewExpiresAt?: string | null;
}>;
export type SubjectLibraryQuery = {
  category?: SubjectCategory | "all";
  search?: string;
  favoriteOnly?: boolean;
  limit?: number;
  cursor?: string;
};

export const SUBJECT_CATEGORIES: readonly Readonly<{ id: SubjectCategory; label: string }>[] = Object.freeze([
  { id: "character", label: "角色" },
  { id: "scene", label: "场景" },
  { id: "prop", label: "道具" },
  { id: "voice", label: "音色" },
  { id: "other", label: "其他" }
]);
export const SUBJECT_LIBRARY_CHANGED_EVENT = "ahabird:subject-library-changed";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export function getSubjectCategoriesForMediaKind(kind: SubjectAssetSource["mediaKind"]): readonly SubjectCategory[] {
  if (kind === "image") return ["character", "scene", "prop", "other"];
  if (kind === "audio") return ["voice", "other"];
  if (kind === "video") return ["other"];
  return [];
}

export function isSubjectAssetEligible(asset: SubjectAssetSource): boolean {
  return UUID.test(asset.assetId) && getSubjectCategoriesForMediaKind(asset.mediaKind).length > 0;
}

export function getDefaultSubjectName(value: string): string {
  return Array.from(value.trim(), (character) => {
    const point = character.codePointAt(0) ?? 0;
    return point <= 31 || point === 127 ? " " : character;
  }).join("")
    .replace(/\.(?:png|jpe?g|webp|gif|avif|mp4|mov|webm|mp3|wav|m4a|ogg|flac)$/iu, "")
    .trim().slice(0, 200);
}

export function createSubjectLibraryClient(){
  const patch=(item:SubjectLibraryItem,key:string,fields:object)=>apiRequest<SubjectLibraryItem>("/subjects/"+item.id,{method:"PATCH",body:{stateVersion:item.stateVersion,key,...fields}})
  return {
    list:(query:SubjectLibraryQuery)=>apiRequest<{items:SubjectLibraryItem[];nextCursor:string|null}>("/subjects/search",{body:query}),
    add:(key:string,asset:SubjectAssetSource,category:SubjectCategory,name:string)=>apiRequest<SubjectLibraryItem>("/subjects",{body:{key,assetId:asset.assetId,category,name}}),
    resolvePreview:async(item:SubjectLibraryItem,_force?:boolean)=>({...item,previewUrl:mediaPath(item.assetId)}),
    toggleFavorite:(item:SubjectLibraryItem,key:string)=>patch(item,key,{isFavorite:!item.isFavorite}),
    remove:(item:SubjectLibraryItem,key:string)=>apiRequest("/subjects/"+item.id,{method:"DELETE",body:{key,stateVersion:item.stateVersion}}),
    rename:(item:SubjectLibraryItem,name:string,key:string)=>patch(item,key,{name}),
    refreshItem:(item:SubjectLibraryItem,_options:unknown)=>apiRequest<SubjectLibraryItem>("/subjects/"+item.id)
  }
}
export type SubjectLibraryClient=ReturnType<typeof createSubjectLibraryClient>
