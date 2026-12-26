export type V2ModelCapabilityPath =
  | "prompt"
  | "aspectRatio"
  | "resolution"
  | "outputFormat"
  | "background"
  | "outputCount"
  | "googleSearch"
  | "dimensions.width"
  | "dimensions.height"
  | "quality"
  | "durationSeconds"
  | "text"
  | "voice"
  | "instruction"
  | "rate"
  | "referenceMode"
  | "generateAudio"
  | "watermark"
  | "references.images"
  | "references.videos"
  | "references.audios"
  | "references.speaker"
  | "references.emotion";

export type V2ModelCapabilityUi = Readonly<{
  control: "prompt" | "select" | "toggle" | "number" | "asset_picker";
  label: string;
  helperText?: string;
}>;

export type V2ModelCapabilityField = Readonly<{
  path: V2ModelCapabilityPath;
  type: "string" | "boolean" | "integer" | "enum" | "asset" | "asset_list";
  required: boolean;
  default?: string | number | boolean | readonly string[];
  enum?: readonly string[];
  min?: number;
  max?: number;
  step?: number;
  values?: readonly number[];
  itemKind?: "image" | "video" | "audio";
  unique?: true;
  allowCustomVoices?: boolean;
  ui: V2ModelCapabilityUi;
}>;

export type V2ModelCapabilitySchema = Readonly<{
  schemaVersion: "model-capability.v1" | "model-capability.v2";
  inputContractVersion: "image.v1" | "image.v2" | "video.v1" | "speech.v1";
  fields: readonly V2ModelCapabilityField[];
  constraints: readonly Readonly<Record<string, unknown>>[];
}>;

export type V2PublicModelCapabilityContract = Readonly<{
  contractVersion: string;
  schema: V2ModelCapabilitySchema;
}>;

export type V2ImageCapabilityProfile = Readonly<{
  maxOutputs?: number;
  qualityOptions?: readonly string[];
  defaultQuality?: string;
  supportsTransparentBackground?: boolean;
  aspectRatioOptions: readonly string[];
  aspectRatioOptionsByResolution?: Readonly<Record<string, readonly string[]>>;
  defaultAspectRatio: string;
  resolutionOptions: readonly string[];
  defaultResolution: string;
  outputFormatOptions: readonly string[];
  defaultOutputFormat: string;
  referenceImageLimit: number;
  promptMaxLength: number | null;
  supportsGoogleSearch: boolean;
}>;

export type V2VideoCapabilityProfile = Readonly<{
  aspectRatioOptions: readonly string[];
  aspectRatioOptionsByResolution?: Readonly<Record<string, readonly string[]>>;
  defaultAspectRatio: string;
  resolutionOptions: readonly string[];
  defaultResolution: string;
  durationMinimum: number;
  durationMaximum: number;
  durationStep: number;
  durationValues?: readonly number[];
  defaultDurationSeconds: number;
  referenceModeOptions: readonly string[];
  defaultReferenceMode: string;
  defaultGenerateAudio: boolean;
  defaultWatermark: boolean;
  fixedGenerateAudio?: boolean;
  fixedWatermark?: boolean;
  referenceImageLimit: number;
  referenceVideoLimit: number;
  referenceAudioLimit: number;
  referenceTotalLimit: number;
  promptMaxLength: number;
}>;

export type V2DynamicImageCapabilityProfile = Readonly<{
  width: Readonly<{ minimum: number; maximum: number; step: number; defaultValue: number }>;
  height: Readonly<{ minimum: number; maximum: number; step: number; defaultValue: number }>;
  minimumPixels: number;
  maximumPixels: number;
  maximumAspectRatio: Readonly<{ numerator: number; denominator: number }>;
  qualityOptions: readonly string[];
  defaultQuality: string;
  outputFormatOptions: readonly string[];
  defaultOutputFormat: string;
  referenceImageLimit: number;
  promptMaxLength: number;
  supportsGoogleSearch: boolean;
}>;

const CONTRACT_VERSION = /^mcv[12]\.[A-Za-z0-9_-]{24}$/u;
const IMAGE_PATHS = new Set<string>([
  "prompt", "aspectRatio", "resolution", "outputFormat", "outputCount", "quality", "background", "googleSearch",
  "references.images"
]);
const VIDEO_PATHS = new Set<string>(["prompt", "aspectRatio", "resolution", "durationSeconds",
  "referenceMode", "generateAudio", "watermark", "references.images", "references.videos",
  "references.audios"]);
const SPEECH_PATHS = new Set<string>(["text", "references.speaker", "references.emotion"]);
const CONTROLS = new Set<string>(["prompt", "select", "toggle", "number", "asset_picker"]);
const SCHEMA_KEYS = ["schemaVersion", "inputContractVersion", "fields", "constraints"] as const;
const CONTRACT_KEYS = ["contractVersion", "schema"] as const;
const BASE_FIELD_KEYS = ["path", "type", "required", "ui"] as const;
const UI_REQUIRED_KEYS = ["control", "label"] as const;
const UI_OPTIONAL_KEYS = ["helperText"] as const;

const plain = (value: unknown): value is Record<string, unknown> => Boolean(
  value && typeof value === "object" && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype
);
const exact = (value: Record<string, unknown>, keys: readonly string[]) => {
  const actual = Object.keys(value);
  return actual.length === keys.length && actual.every((key) => keys.includes(key));
};
const exactOptional = (value: Record<string, unknown>, required: readonly string[],
  optional: readonly string[]) => required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
const safeText = (value: unknown, maximum: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= maximum &&
  !Array.from(value).some((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point <= 31 || point === 127;
  });
const safeInteger = (value: unknown, minimum: number, maximum: number): value is number =>
  Number.isSafeInteger(value) && Number(value) >= minimum && Number(value) <= maximum;

const readDenseArray = (value: unknown, maximum: number): readonly unknown[] => {
  if (!Array.isArray(value) || value.length > maximum) throw new TypeError("Invalid model capability");
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) throw new TypeError("Invalid model capability");
  }
  return value;
};

const readUi = (value: unknown, expected: V2ModelCapabilityUi["control"]): V2ModelCapabilityUi => {
  if (!plain(value) || !exactOptional(value, UI_REQUIRED_KEYS, UI_OPTIONAL_KEYS) ||
    !CONTROLS.has(String(value.control || "")) || value.control !== expected ||
    !safeText(value.label, 64) ||
    (value.helperText !== undefined && !safeText(value.helperText, 256))) {
    throw new TypeError("Invalid model capability UI");
  }
  return Object.freeze({ control: expected, label: value.label,
    ...(typeof value.helperText === "string" ? { helperText: value.helperText } : {}) });
};

const fieldKeys = (additional: readonly string[]) => [...BASE_FIELD_KEYS, ...additional];

const readField = (value: unknown): V2ModelCapabilityField => {
  if (!plain(value) || !safeText(value.path, 64) || !IMAGE_PATHS.has(value.path) ||
    typeof value.required !== "boolean") throw new TypeError("Invalid model capability field");
  const path = value.path as V2ModelCapabilityPath;
  if (value.type === "string") {
    if (!exact(value, fieldKeys(["min", "max"])) ||
      !safeInteger(value.min, 0, 20_000) || !safeInteger(value.max, Number(value.min), 20_000)) {
      throw new TypeError("Invalid model capability field");
    }
    return Object.freeze({ path, type: "string", required: value.required,
      min: value.min, max: value.max, ui: readUi(value.ui, "prompt") });
  }
  if (value.type === "boolean") {
    if (!exact(value, BASE_FIELD_KEYS)) throw new TypeError("Invalid model capability field");
    return Object.freeze({ path, type: "boolean", required: value.required,
      ui: readUi(value.ui, "toggle") });
  }
  if (value.type === "integer") {
    if (!exact(value, fieldKeys(["default", "min", "max", "step"])) ||
      !safeInteger(value.min, 0, Number.MAX_SAFE_INTEGER) ||
      !safeInteger(value.max, Number(value.min), Number.MAX_SAFE_INTEGER) ||
      !safeInteger(value.step, 1, Number.MAX_SAFE_INTEGER) ||
      !safeInteger(value.default, Number(value.min), Number(value.max)) ||
      (Number(value.default) - Number(value.min)) % Number(value.step) !== 0) {
      throw new TypeError("Invalid model capability field");
    }
    return Object.freeze({ path, type: "integer", required: value.required,
      default: value.default as number, min: value.min, max: value.max, step: value.step,
      ui: readUi(value.ui, "number") });
  }
  if (value.type === "enum") {
    if (!exact(value, fieldKeys(["default", "enum"])) || !safeText(value.default, 64)) {
      throw new TypeError("Invalid model capability field");
    }
    const options = readDenseArray(value.enum, 64).map((option) => {
      if (!safeText(option, 64)) throw new TypeError("Invalid model capability field");
      return option;
    });
    if (options.length === 0 || new Set(options).size !== options.length ||
      !options.includes(value.default)) throw new TypeError("Invalid model capability field");
    return Object.freeze({ path, type: "enum", required: value.required,
      default: value.default, enum: Object.freeze(options), ui: readUi(value.ui, "select") });
  }
  if (value.type !== "asset_list" ||
    !exact(value, fieldKeys(["default", "min", "max", "itemKind", "unique"])) ||
    path !== "references.images" || !Array.isArray(value.default) || value.default.length !== 0 ||
    !safeInteger(value.min, 0, 64) || !safeInteger(value.max, Number(value.min), 64) ||
    value.itemKind !== "image" || value.unique !== true) {
    throw new TypeError("Invalid model capability field");
  }
  return Object.freeze({ path, type: "asset_list", required: value.required,
    default: Object.freeze([]), min: value.min, max: value.max, itemKind: "image", unique: true,
    ui: readUi(value.ui, "asset_picker") });
};

const readVideoField = (value: unknown): V2ModelCapabilityField => {
  if (!plain(value) || typeof value.path !== "string" || !VIDEO_PATHS.has(value.path) ||
    value.required !== true) throw new TypeError("Invalid video capability field");
  const path = value.path as V2ModelCapabilityPath;
  if (path === "prompt") {
    if (value.type !== "string" || !exact(value, fieldKeys(["min", "max"])) ||
      !safeInteger(value.min, 0, 20_000) || !safeInteger(value.max, Number(value.min), 20_000)) {
      throw new TypeError("Invalid video capability field");
    }
    return Object.freeze({ path, type: "string", required: true, min: value.min,
      max: value.max, ui: readUi(value.ui, "prompt") });
  }
  if (["aspectRatio", "resolution", "referenceMode"].includes(path)) {
    if (value.type !== "enum" || !exact(value, fieldKeys(["default", "enum"])) ||
      !safeText(value.default, 64)) throw new TypeError("Invalid video capability field");
    const options = readDenseArray(value.enum, 64).map((option) => {
      if (!safeText(option, 64)) throw new TypeError("Invalid video capability field");
      return option;
    });
    if (options.length < 1 || new Set(options).size !== options.length ||
      !options.includes(value.default) || (path === "referenceMode" && options.some((option) =>
        !["none", "first_frame", "first_last_frame", "multimodal", "video_reference"]
          .includes(option)))) throw new TypeError("Invalid video capability field");
    return Object.freeze({ path, type: "enum", required: true, default: value.default,
      enum: Object.freeze(options), ui: readUi(value.ui, "select") });
  }
  if (path === "durationSeconds") {
    if (value.type !== "integer" || !exactOptional(value, fieldKeys(["default", "min", "max", "step"]), ["values"]) ||
      !safeInteger(value.min, 1, 3600) || !safeInteger(value.max, Number(value.min), 3600) ||
      !safeInteger(value.step, 1, 3600) ||
      !safeInteger(value.default, Number(value.min), Number(value.max)) ||
      (Number(value.default) - Number(value.min)) % Number(value.step) !== 0) {
      throw new TypeError("Invalid video capability field");
    }
    const values = Object.hasOwn(value, "values") ? readDenseArray(value.values, 64) : null;
    if (values && (!values.length || new Set(values).size !== values.length || !values.includes(value.default) ||
      values.some(item => !safeInteger(item, Number(value.min), Number(value.max)) ||
        (Number(item) - Number(value.min)) % Number(value.step) !== 0))) throw new TypeError("Invalid video capability field");
    return Object.freeze({ path, type: "integer", required: true, default: value.default as number,
      min: value.min, max: value.max, step: value.step,
      ...(values ? { values: Object.freeze(values as number[]) } : {}), ui: readUi(value.ui, "number") });
  }
  if (["generateAudio", "watermark"].includes(path)) {
    if (value.type !== "boolean" || !exact(value, fieldKeys(["default"])) ||
      typeof value.default !== "boolean") throw new TypeError("Invalid video capability field");
    return Object.freeze({ path, type: "boolean", required: true, default: value.default,
      ui: readUi(value.ui, "toggle") });
  }
  const kind = path === "references.images" ? "image" : path === "references.videos"
    ? "video" : "audio";
  if (value.type !== "asset_list" ||
    !exact(value, fieldKeys(["default", "min", "max", "itemKind", "unique"])) ||
    !Array.isArray(value.default) || value.default.length !== 0 ||
    !safeInteger(value.min, 0, 64) || !safeInteger(value.max, Number(value.min), Number.MAX_SAFE_INTEGER) ||
    value.itemKind !== kind || value.unique !== true) throw new TypeError("Invalid video capability field");
  return Object.freeze({ path, type: "asset_list", required: true, default: Object.freeze([]),
    min: value.min, max: value.max, itemKind: kind, unique: true,
    ui: readUi(value.ui, "asset_picker") });
};

const readVideoConstraints = (value: unknown, fields: readonly V2ModelCapabilityField[]) => {
  const constraints = readDenseArray(value, 32);
  if (constraints.some(item => !plain(item))) throw new TypeError("Invalid video capability constraints");
  const matrices = constraints.filter(item => plain(item) && item.kind === "enum_matrix");
  if (matrices.length > 1) throw new TypeError("Invalid video capability constraints");
  if (matrices.length) readImageV1Constraints(matrices, fields);
  const required = constraints.filter(item => plain(item) && item.kind !== "boolean_equals" && item.kind !== "enum_matrix");
  const booleans = constraints.filter(item => plain(item) && item.kind === "boolean_equals") as Record<string, unknown>[];
  if (required.length < 1 || required.length > 7 || constraints.length > 10 || new Set(required.map((item) =>
    plain(item) ? item.kind === "count_when" && plain(item.when) ? `${item.kind}:${item.when.value}` : item.kind : null)).size !== required.length || required.some((item) => !plain(item) ||
      !["sum_max", "requires_non_empty", "requires_any_non_empty", "weighted_sum_max", "forbid_non_empty_when", "count_when"]
        .includes(String(item.kind))) || new Set(booleans.map(item => item.path)).size !== booleans.length ||
      booleans.some(item => !exact(item, ["kind", "path", "value"]) || !["generateAudio", "watermark"].includes(String(item.path)) ||
        typeof item.value !== "boolean" || fields.find(field => field.path === item.path)?.default !== item.value)) throw new TypeError("Invalid video capability constraints");
  const referencePaths = ["references.images", "references.videos", "references.audios"];
  if (!constraints.some(item => plain(item) && item.kind === "sum_max") ||
    constraints.some(item => plain(item) && item.kind === "requires_non_empty") &&
      constraints.some(item => plain(item) && item.kind === "requires_any_non_empty")) throw new TypeError("Invalid video capability constraints");
  const samePaths = (paths: unknown) => Array.isArray(paths) &&
    JSON.stringify(paths) === JSON.stringify(referencePaths);
  for (const constraint of constraints) {
    if (!plain(constraint)) throw new TypeError("Invalid video capability constraints");
    if (constraint.kind === "sum_max" && (!exact(constraint, ["kind", "paths", "max"]) ||
      !samePaths(constraint.paths) || !safeInteger(constraint.max, 0, Number.MAX_SAFE_INTEGER))) {
      throw new TypeError("Invalid video capability constraints");
    }
    if (constraint.kind === "requires_non_empty" &&
      (!exact(constraint, ["kind", "ifPath", "thenPath"]) ||
      constraint.ifPath !== "references.audios" || constraint.thenPath !== "references.images")) {
      throw new TypeError("Invalid video capability constraints");
    }
    if (constraint.kind === "requires_any_non_empty" &&
      (!exact(constraint, ["kind", "ifPath", "thenPaths"]) || constraint.ifPath !== "references.audios" ||
        JSON.stringify(constraint.thenPaths) !== JSON.stringify(["references.images", "references.videos"]))) {
      throw new TypeError("Invalid video capability constraints");
    }
    if (constraint.kind === "weighted_sum_max") {
      const items = readDenseArray(constraint.items, 3);
      if (!exact(constraint, ["kind", "items", "max"]) || !safeInteger(constraint.max, 1, 64) || !items.length ||
        new Set(items.map(item => plain(item) ? item.path : null)).size !== items.length ||
        items.some((item, index) => !plain(item) || !exact(item, ["path", "weight"]) || !referencePaths.includes(String(item.path)) ||
          !safeInteger(item.weight, 1, 64) || fields.find(field => field.path === item.path)?.type !== "asset_list" ||
          (index > 0 && referencePaths.indexOf(String(item.path)) <= referencePaths.indexOf(String((items[index - 1] as Record<string, unknown>).path))))) {
        throw new TypeError("Invalid video capability constraints");
      }
    }
    if (constraint.kind === "forbid_non_empty_when" &&
      (!exact(constraint, ["kind", "when", "paths"]) || !plain(constraint.when) ||
      !exact(constraint.when, ["path", "op", "value"]) ||
      constraint.when.path !== "referenceMode" || constraint.when.op !== "eq" ||
      constraint.when.value !== "none" || !samePaths(constraint.paths))) {
      throw new TypeError("Invalid video capability constraints");
    }
    if (constraint.kind === "count_when" &&
      (!exact(constraint, ["kind", "when", "path", "min", "max"]) ||
      !plain(constraint.when) || !exact(constraint.when, ["path", "op", "value"]) ||
      constraint.when.path !== "referenceMode" || constraint.when.op !== "eq" ||
      !["first_frame", "first_last_frame"].includes(String(constraint.when.value)) ||
      constraint.path !== "references.images" || constraint.min !== (constraint.when.value === "first_frame" ? 1 : 2) ||
      constraint.max !== constraint.min)) {
      throw new TypeError("Invalid video capability constraints");
    }
  }
  return Object.freeze(constraints.map((item) => Object.freeze(structuredClone(item))));
};

const SYSTEM_VOICE_PATHS = new Set(["text", "voice", "instruction", "rate"]);
const readSystemVoiceField = (value: unknown): V2ModelCapabilityField => {
  if (!plain(value) || !SYSTEM_VOICE_PATHS.has(String(value.path))) throw new TypeError("Invalid speech field");
  const path = value.path as V2ModelCapabilityPath;
  if (path === "text" || path === "instruction") {
    const required = path === "text";
    if (!exact(value, fieldKeys(["min", "max"])) || value.type !== "string" ||
      value.required !== required || value.min !== (required ? 1 : 0) ||
      !safeInteger(value.max, Number(value.min), 20000)) throw new TypeError("Invalid speech text field");
    return Object.freeze({ path, type: "string", required, min: Number(value.min),
      max: Number(value.max), ui: readUi(value.ui, "prompt") });
  }
  if (!exact(value, fieldKeys(["enum", "default", ...(value.path === "voice" && Object.hasOwn(value, "allowCustomVoices") ? ["allowCustomVoices"] : [])])) || value.allowCustomVoices !== undefined && (path !== "voice" || typeof value.allowCustomVoices !== "boolean") || value.type !== "enum" || value.required !== true ||
    !Array.isArray(value.enum) || !value.enum.length || value.enum.length > 100 ||
    new Set(value.enum).size !== value.enum.length || value.enum.some(item => typeof item !== "string" ||
      !item || item.length > 128 || path === "rate" && (!Number.isFinite(Number(item)) || Number(item) < 0.5 || Number(item) > 2)) ||
    !value.enum.includes(value.default)) throw new TypeError("Invalid speech selection field");
  return Object.freeze({ path, type: "enum", required: true, default: String(value.default),
    enum: Object.freeze(value.enum as string[]), ...(typeof value.allowCustomVoices === "boolean" ? { allowCustomVoices: value.allowCustomVoices } : {}), ui: readUi(value.ui, "select") });
};

const readSpeechField = (value: unknown): V2ModelCapabilityField => {
  if (!plain(value) || typeof value.path !== "string" || !SPEECH_PATHS.has(value.path)) {
    throw new TypeError("Invalid speech capability field");
  }
  const path = value.path as V2ModelCapabilityPath;
  if (path === "text") {
    if (value.type !== "string" || value.required !== true ||
      !exact(value, fieldKeys(["min", "max"])) ||
      !safeInteger(value.min, 1, 20_000) ||
      !safeInteger(value.max, Number(value.min), 20_000)) {
      throw new TypeError("Invalid speech capability field");
    }
    return Object.freeze({ path, type: "string", required: true, min: value.min,
      max: value.max, ui: readUi(value.ui, "prompt") });
  }
  const speaker = path === "references.speaker";
  if (value.type !== "asset" || value.required !== speaker ||
    !exact(value, fieldKeys(["itemKind"])) || value.itemKind !== "audio") {
    throw new TypeError("Invalid speech capability field");
  }
  return Object.freeze({ path, type: "asset", required: speaker, itemKind: "audio",
    ui: readUi(value.ui, "asset_picker") });
};

const readSpeechConstraints = (value: unknown) => {
  const constraints = readDenseArray(value, 1);
  const constraint = constraints[0];
  if (constraints.length !== 1 || !plain(constraint) ||
    !exact(constraint, ["kind", "paths"]) || constraint.kind !== "distinct_assets" ||
    !Array.isArray(constraint.paths) || JSON.stringify(constraint.paths) !==
      JSON.stringify(["references.speaker", "references.emotion"])) {
    throw new TypeError("Invalid speech capability constraints");
  }
  return Object.freeze([Object.freeze({ kind: "distinct_assets",
    paths: Object.freeze(["references.speaker", "references.emotion"]) })]);
};

const readImageV1Constraints = (value: unknown, fields: readonly V2ModelCapabilityField[]) => {
  const constraints = readDenseArray(value, 32);
  if (constraints.length === 0) return Object.freeze([]);
  if (constraints.length !== 1 || !plain(constraints[0]) ||
    !exact(constraints[0], ["kind", "rowPath", "columnPath", "rows"]) ||
    constraints[0].kind !== "enum_matrix" || constraints[0].rowPath !== "resolution" ||
    constraints[0].columnPath !== "aspectRatio") {
    throw new TypeError("Invalid image capability constraints");
  }
  const resolution = fields.find((field) => field.path === "resolution");
  const aspectRatio = fields.find((field) => field.path === "aspectRatio");
  if (resolution?.type !== "enum" || !Array.isArray(resolution.enum) ||
    typeof resolution.default !== "string" || aspectRatio?.type !== "enum" ||
    !Array.isArray(aspectRatio.enum) || typeof aspectRatio.default !== "string") {
    throw new TypeError("Invalid image capability constraints");
  }
  const rows = readDenseArray(constraints[0].rows, 64);
  if (rows.length !== resolution.enum.length) {
    throw new TypeError("Invalid image capability constraints");
  }
  const seenRows = new Set<string>();
  const parsedRows = rows.map((row, rowIndex) => {
    if (!plain(row) || !exact(row, ["row", "columns"]) || !safeText(row.row, 64) ||
      row.row !== resolution.enum?.[rowIndex] || seenRows.has(row.row)) {
      throw new TypeError("Invalid image capability constraints");
    }
    seenRows.add(row.row);
    const columns = readDenseArray(row.columns, 64).map((column) => {
      if (!safeText(column, 64) || !aspectRatio.enum?.includes(column)) {
        throw new TypeError("Invalid image capability constraints");
      }
      return column;
    });
    if (columns.length === 0 || new Set(columns).size !== columns.length ||
      columns.some((column, index) => index > 0 &&
        Number(aspectRatio.enum?.indexOf(column)) <=
          Number(aspectRatio.enum?.indexOf(columns[index - 1] ?? "")))) {
      throw new TypeError("Invalid image capability constraints");
    }
    return Object.freeze({ row: row.row, columns: Object.freeze(columns) });
  });
  if (resolution.enum.some((row) => !seenRows.has(row))) {
    throw new TypeError("Invalid image capability constraints");
  }
  const defaultRow = parsedRows.find(({ row }) => row === resolution.default);
  if (!defaultRow?.columns.includes(aspectRatio.default) ||
    aspectRatio.enum.some((column) => !parsedRows.some(({ columns }) => columns.includes(column)))) {
    throw new TypeError("Invalid image capability constraints");
  }
  return Object.freeze([Object.freeze({ kind: "enum_matrix", rowPath: "resolution",
    columnPath: "aspectRatio", rows: Object.freeze(parsedRows) })]);
};

const IMAGE_V2_PATHS = new Set(["prompt", "dimensions.width", "dimensions.height", "quality",
  "outputFormat", "googleSearch", "references.images"]);
const readImageV2Field = (value: unknown): V2ModelCapabilityField => {
  if (!plain(value) || typeof value.path !== "string" || !IMAGE_V2_PATHS.has(value.path) ||
    value.required !== true) throw new TypeError("Invalid image.v2 capability field");
  const path = value.path as V2ModelCapabilityPath;
  if (path === "prompt") return readField(value);
  if (["dimensions.width", "dimensions.height"].includes(path)) {
    if (value.type !== "integer" || !exact(value, fieldKeys(["default", "min", "max", "step"])) ||
      !safeInteger(value.min, 16, 16_384) || !safeInteger(value.max, Number(value.min), 16_384) ||
      !safeInteger(value.step, 1, Number(value.max)) ||
      !safeInteger(value.default, Number(value.min), Number(value.max)) ||
      (Number(value.default) - Number(value.min)) % Number(value.step) !== 0) {
      throw new TypeError("Invalid image.v2 dimension field");
    }
    return Object.freeze({ path, type: "integer", required: true, default: Number(value.default),
      min: Number(value.min), max: Number(value.max), step: Number(value.step),
      ui: readUi(value.ui, "number") });
  }
  if (["quality", "outputFormat"].includes(path)) {
    if (value.type !== "enum" || !exact(value, fieldKeys(["default", "enum"])) ||
      !safeText(value.default, 64)) throw new TypeError("Invalid image.v2 enum field");
    const values = readDenseArray(value.enum, 64).map((item) => {
      if (!safeText(item, 64)) throw new TypeError("Invalid image.v2 enum field");
      return item;
    });
    if (values.length < 1 || new Set(values).size !== values.length ||
      !values.includes(value.default)) throw new TypeError("Invalid image.v2 enum field");
    return Object.freeze({ path, type: "enum", required: true, default: value.default,
      enum: Object.freeze(values), ui: readUi(value.ui, "select") });
  }
  if (path === "googleSearch") {
    if (value.type !== "boolean" || !exact(value, BASE_FIELD_KEYS)) {
      throw new TypeError("Invalid image.v2 search field");
    }
    return Object.freeze({ path, type: "boolean", required: true,
      ui: readUi(value.ui, "toggle") });
  }
  return readField(value);
};
const readImageV2Constraints = (value: unknown) => {
  const constraints = readDenseArray(value, 2);
  if (constraints.length !== 2) throw new TypeError("Invalid image.v2 constraints");
  const pixel = constraints.find((item) => plain(item) && item.kind === "pixel_count_range");
  const ratio = constraints.find((item) => plain(item) && item.kind === "aspect_ratio_max");
  if (!plain(pixel) || !exact(pixel, ["kind", "min", "max"]) ||
    !safeInteger(pixel.min, 256, 268_435_456) ||
    !safeInteger(pixel.max, Number(pixel.min), 268_435_456) ||
    !plain(ratio) || !exact(ratio, ["kind", "numerator", "denominator"]) ||
    !safeInteger(ratio.numerator, 1, 1_000) ||
    !safeInteger(ratio.denominator, 1, Number(ratio.numerator))) {
    throw new TypeError("Invalid image.v2 constraints");
  }
  return Object.freeze([Object.freeze({ kind: "pixel_count_range", min: Number(pixel.min),
    max: Number(pixel.max) }), Object.freeze({ kind: "aspect_ratio_max",
    numerator: Number(ratio.numerator), denominator: Number(ratio.denominator) })]);
};
const readImageV2Contract = (value: Record<string, unknown>): V2PublicModelCapabilityContract => {
  if (!/^mcv2\.[A-Za-z0-9_-]{24}$/u.test(String(value.contractVersion)) ||
    !plain(value.schema) || !exact(value.schema, SCHEMA_KEYS) ||
    value.schema.schemaVersion !== "model-capability.v2" ||
    value.schema.inputContractVersion !== "image.v2") {
    throw new TypeError("Invalid image.v2 capability contract");
  }
  const fields = readDenseArray(value.schema.fields, 64).map(readImageV2Field);
  const paths = new Set(fields.map(({ path }) => path));
  const required: V2ModelCapabilityPath[] = ["prompt", "dimensions.width", "dimensions.height",
    "quality", "outputFormat", "references.images"];
  if (paths.size !== fields.length || required.some((path) => !paths.has(path))) {
    throw new TypeError("Invalid image.v2 capability fields");
  }
  const constraints = readImageV2Constraints(value.schema.constraints);
  const byPath = new Map(fields.map((field) => [field.path, field]));
  const width = Number(byPath.get("dimensions.width")?.default);
  const height = Number(byPath.get("dimensions.height")?.default);
  const pixel = constraints[0] as Readonly<{ kind: string; min: number; max: number }>;
  const ratio = constraints[1] as Readonly<{ kind: string; numerator: number; denominator: number }>;
  if (width * height < pixel.min || width * height > pixel.max ||
    Math.max(width, height) * ratio.denominator > Math.min(width, height) * ratio.numerator) {
    throw new TypeError("Invalid image.v2 default dimensions");
  }
  return Object.freeze({ contractVersion: String(value.contractVersion), schema: Object.freeze({
    schemaVersion: "model-capability.v2", inputContractVersion: "image.v2",
    fields: Object.freeze(fields), constraints
  }) });
};

export function readPublicModelCapabilityContract(
  value: unknown
): V2PublicModelCapabilityContract {
  if (!plain(value) || !exact(value, CONTRACT_KEYS) ||
    !CONTRACT_VERSION.test(String(value.contractVersion || "")) || !plain(value.schema)) {
    throw new TypeError("Invalid public model capability contract");
  }
  if (value.schema.schemaVersion === "model-capability.v2") return readImageV2Contract(value);
  if (!/^mcv1\.[A-Za-z0-9_-]{24}$/u.test(String(value.contractVersion)) ||
    !exact(value.schema, SCHEMA_KEYS) || value.schema.schemaVersion !== "model-capability.v1" ||
    !["image.v1", "video.v1", "speech.v1"].includes(String(value.schema.inputContractVersion))) {
    throw new TypeError("Invalid public model capability contract");
  }
  const video = value.schema.inputContractVersion === "video.v1";
  const speech = value.schema.inputContractVersion === "speech.v1";
  const systemVoice = speech && Array.isArray(value.schema.fields) && value.schema.fields.some(field => plain(field) && field.path === "voice");
  const speechPaths = systemVoice ? SYSTEM_VOICE_PATHS : SPEECH_PATHS;
  const capabilityFields = readDenseArray(value.schema.fields, 64)
    .map(systemVoice ? readSystemVoiceField : speech ? readSpeechField : video ? readVideoField : readField);
  if (capabilityFields.length === 0 ||
    new Set(capabilityFields.map((field) => field.path)).size !== capabilityFields.length ||
    (video && (capabilityFields.length !== VIDEO_PATHS.size ||
      [...VIDEO_PATHS].some((path) => !capabilityFields.some((field) => field.path === path)))) ||
    (speech && (capabilityFields.length !== speechPaths.size ||
      [...speechPaths].some((path) => !capabilityFields.some((field) => field.path === path))))) {
    throw new TypeError("Invalid public model capability fields");
  }
  if (systemVoice && (!Array.isArray(value.schema.constraints) || value.schema.constraints.length)) throw new TypeError("Invalid speech constraints");
  const constraints: readonly Readonly<Record<string, unknown>>[] = systemVoice ? [] : video
    ? readVideoConstraints(value.schema.constraints, capabilityFields)
    : speech ? readSpeechConstraints(value.schema.constraints)
      : readImageV1Constraints(value.schema.constraints, capabilityFields);
  return Object.freeze({ contractVersion: value.contractVersion as string,
    schema: Object.freeze({ schemaVersion: "model-capability.v1",
      inputContractVersion: value.schema.inputContractVersion as "image.v1" | "video.v1" | "speech.v1",
      fields: Object.freeze(capabilityFields), constraints }) });
}

export function resolveImageCapabilityProfile(
  contract: V2PublicModelCapabilityContract
): V2ImageCapabilityProfile {
  const fields = new Map(contract.schema.fields.map((field) => [field.path, field]));
  const aspectRatio = fields.get("aspectRatio");
  const resolution = fields.get("resolution");
  const outputFormat = fields.get("outputFormat");
  const references = fields.get("references.images");
  const prompt = fields.get("prompt");
  if (aspectRatio?.type !== "enum" || !Array.isArray(aspectRatio.enum) ||
    typeof aspectRatio.default !== "string" || resolution?.type !== "enum" ||
    !Array.isArray(resolution.enum) || typeof resolution.default !== "string" ||
    outputFormat?.type !== "enum" || !Array.isArray(outputFormat.enum) ||
    typeof outputFormat.default !== "string" || references?.type !== "asset_list" ||
    !Number.isSafeInteger(references.max) || Number(references.max) < 0) {
    throw new TypeError("Image capability contract is incomplete");
  }
  const count = fields.get("outputCount"), quality = fields.get("quality"), background = fields.get("background");
  if (count && (count.type !== "integer" || count.min !== 1 || count.step !== 1 || count.default !== 1 || !safeInteger(count.max, 1, 8)) ||
    quality && (quality.type !== "enum" || typeof quality.default !== "string") ||
    background && (background.type !== "enum" || background.default !== "opaque" || !background.enum?.includes("transparent"))) {
    throw new TypeError("Image output capability is invalid");
  }
  const matrix = contract.schema.constraints.find((constraint) => constraint.kind === "enum_matrix");
  const aspectRatioOptionsByResolution = plain(matrix) && Array.isArray(matrix.rows)
    ? Object.freeze(Object.fromEntries(matrix.rows.map((row) => {
        if (!plain(row) || typeof row.row !== "string" || !Array.isArray(row.columns)) {
          throw new TypeError("Image capability contract is incomplete");
        }
        return [row.row, Object.freeze([...row.columns] as string[])];
      })))
    : undefined;
  return Object.freeze({
    ...(count ? { maxOutputs: count.max } : {}),
    ...(quality ? { qualityOptions: quality.enum, defaultQuality: quality.default as string } : {}),
    ...(background ? { supportsTransparentBackground: true } : {}),
    aspectRatioOptions: Object.freeze([...aspectRatio.enum]),
    ...(aspectRatioOptionsByResolution ? { aspectRatioOptionsByResolution } : {}),
    defaultAspectRatio: aspectRatio.default,
    resolutionOptions: Object.freeze([...resolution.enum]),
    defaultResolution: resolution.default,
    outputFormatOptions: Object.freeze([...outputFormat.enum]),
    defaultOutputFormat: outputFormat.default,
    referenceImageLimit: Number(references.max),
    promptMaxLength: prompt?.type === "string" && Number.isSafeInteger(prompt.max)
      ? Number(prompt.max)
      : null,
    supportsGoogleSearch: fields.get("googleSearch")?.type === "boolean"
  });
}

export function resolveImageCapabilityAspectRatioOptions(
  profile: V2ImageCapabilityProfile,
  resolution: string
): readonly string[] {
  const matrix = profile.aspectRatioOptionsByResolution;
  if (!matrix) return profile.aspectRatioOptions;
  const normalizedResolution = String(resolution || "").trim().toLowerCase();
  const matchedRow = Object.keys(matrix).find(
    (row) => row.trim().toLowerCase() === normalizedResolution
  );
  return matchedRow ? matrix[matchedRow] ?? profile.aspectRatioOptions : profile.aspectRatioOptions;
}

export function resolveDynamicImageCapabilityProfile(
  contract: V2PublicModelCapabilityContract
): V2DynamicImageCapabilityProfile {
  if (contract.schema.inputContractVersion !== "image.v2" ||
    contract.schema.schemaVersion !== "model-capability.v2") {
    throw new TypeError("Dynamic image capability contract is unavailable");
  }
  const fields = new Map(contract.schema.fields.map((field) => [field.path, field]));
  const integer = (path: V2ModelCapabilityPath) => {
    const field = fields.get(path);
    if (field?.type !== "integer" || !Number.isSafeInteger(field.min) ||
      !Number.isSafeInteger(field.max) || !Number.isSafeInteger(field.step) ||
      !Number.isSafeInteger(field.default)) throw new TypeError("Dynamic image field is incomplete");
    return Object.freeze({ minimum: Number(field.min), maximum: Number(field.max),
      step: Number(field.step), defaultValue: Number(field.default) });
  };
  const enumField = (path: V2ModelCapabilityPath) => {
    const field = fields.get(path);
    if (field?.type !== "enum" || !Array.isArray(field.enum) ||
      typeof field.default !== "string") throw new TypeError("Dynamic image field is incomplete");
    return field;
  };
  const references = fields.get("references.images");
  const prompt = fields.get("prompt");
  const pixel = contract.schema.constraints.find((item) => item.kind === "pixel_count_range");
  const ratio = contract.schema.constraints.find((item) => item.kind === "aspect_ratio_max");
  if (references?.type !== "asset_list" || !Number.isSafeInteger(references.max) ||
    prompt?.type !== "string" || !Number.isSafeInteger(prompt.max) || !plain(pixel) ||
    !Number.isSafeInteger(pixel.min) || !Number.isSafeInteger(pixel.max) || !plain(ratio) ||
    !Number.isSafeInteger(ratio.numerator) || !Number.isSafeInteger(ratio.denominator)) {
    throw new TypeError("Dynamic image capability is incomplete");
  }
  const quality = enumField("quality");
  const outputFormat = enumField("outputFormat");
  return Object.freeze({ width: integer("dimensions.width"), height: integer("dimensions.height"),
    minimumPixels: Number(pixel.min), maximumPixels: Number(pixel.max),
    maximumAspectRatio: Object.freeze({ numerator: Number(ratio.numerator),
      denominator: Number(ratio.denominator) }),
    qualityOptions: Object.freeze([...(quality.enum ?? [])]), defaultQuality: quality.default as string,
    outputFormatOptions: Object.freeze([...(outputFormat.enum ?? [])]),
    defaultOutputFormat: outputFormat.default as string,
    referenceImageLimit: Number(references.max), promptMaxLength: Number(prompt.max),
    supportsGoogleSearch: fields.get("googleSearch")?.type === "boolean" });
}

export function resolveVideoCapabilityProfile(
  contract: V2PublicModelCapabilityContract
): V2VideoCapabilityProfile {
  if (contract.schema.inputContractVersion !== "video.v1") {
    throw new TypeError("Video capability contract is unavailable");
  }
  const fields = new Map(contract.schema.fields.map((field) => [field.path, field]));
  const enumFacet = (path: V2ModelCapabilityPath) => {
    const field = fields.get(path);
    if (field?.type !== "enum" || !Array.isArray(field.enum) ||
      typeof field.default !== "string") throw new TypeError("Video capability contract is incomplete");
    return field;
  };
  const assetMaximum = (path: V2ModelCapabilityPath) => {
    const field = fields.get(path);
    if (field?.type !== "asset_list" || !Number.isSafeInteger(field.max)) {
      throw new TypeError("Video capability contract is incomplete");
    }
    return Number(field.max);
  };
  const prompt = fields.get("prompt");
  const duration = fields.get("durationSeconds");
  const generateAudio = fields.get("generateAudio");
  const watermark = fields.get("watermark");
  const aspectRatio = enumFacet("aspectRatio");
  const resolution = enumFacet("resolution");
  const referenceMode = enumFacet("referenceMode");
  const total = contract.schema.constraints.find((constraint) => constraint.kind === "sum_max");
  const matrix = contract.schema.constraints.find((constraint) => constraint.kind === "enum_matrix");
  const aspectRatioOptionsByResolution = plain(matrix) && Array.isArray(matrix.rows) ? Object.freeze(Object.fromEntries(
    matrix.rows.map(row => [row.row, Object.freeze([...row.columns])])
  )) : undefined;
  const fixedBoolean = (path: "generateAudio" | "watermark") => {
    const value = contract.schema.constraints.find(rule => rule.kind === "boolean_equals" && rule.path === path)?.value;
    return typeof value === "boolean" ? value : undefined;
  };
  const fixedGenerateAudio = fixedBoolean("generateAudio"), fixedWatermark = fixedBoolean("watermark");
  if (prompt?.type !== "string" || !Number.isSafeInteger(prompt.max) ||
    duration?.type !== "integer" || !Number.isSafeInteger(duration.min) ||
    !Number.isSafeInteger(duration.max) || !Number.isSafeInteger(duration.step) ||
    !Number.isSafeInteger(duration.default) || generateAudio?.type !== "boolean" ||
    typeof generateAudio.default !== "boolean" || watermark?.type !== "boolean" ||
    typeof watermark.default !== "boolean" || !plain(total) || !Number.isSafeInteger(total.max)) {
    throw new TypeError("Video capability contract is incomplete");
  }
  return Object.freeze({ aspectRatioOptions: Object.freeze([...(aspectRatio.enum ?? [])]),
    ...(aspectRatioOptionsByResolution ? { aspectRatioOptionsByResolution } : {}),
    defaultAspectRatio: String(aspectRatio.default),
    resolutionOptions: Object.freeze([...(resolution.enum ?? [])]),
    defaultResolution: String(resolution.default), durationMinimum: Number(duration.min),
    durationMaximum: Number(duration.max), durationStep: Number(duration.step),
    ...(duration.values ? { durationValues: Object.freeze([...duration.values]) } : {}),
    defaultDurationSeconds: Number(duration.default),
    referenceModeOptions: Object.freeze([...(referenceMode.enum ?? [])]),
    defaultReferenceMode: String(referenceMode.default),
    defaultGenerateAudio: generateAudio.default, defaultWatermark: watermark.default,
    ...(fixedGenerateAudio !== undefined ? { fixedGenerateAudio } : {}),
    ...(fixedWatermark !== undefined ? { fixedWatermark } : {}),
    referenceImageLimit: assetMaximum("references.images"),
    referenceVideoLimit: assetMaximum("references.videos"),
    referenceAudioLimit: assetMaximum("references.audios"),
    referenceTotalLimit: Number(total.max), promptMaxLength: Number(prompt.max) });
}

export function isVideoCapabilityDurationAllowed(capability: V2VideoCapabilityProfile, value: number): boolean {
  return Number.isSafeInteger(value) && value >= capability.durationMinimum && value <= capability.durationMaximum &&
    (value - capability.durationMinimum) % capability.durationStep === 0 &&
    (!capability.durationValues || capability.durationValues.includes(value));
}

export function videoCapabilityDurationOptions(capability: V2VideoCapabilityProfile): string[] {
  return capability.durationValues ? capability.durationValues.map(String) : Array.from({
    length: Math.floor((capability.durationMaximum - capability.durationMinimum) / capability.durationStep) + 1
  }, (_, index) => String(capability.durationMinimum + index * capability.durationStep));
}

export function videoCapabilityAspectRatioOptions(capability: V2VideoCapabilityProfile, resolution: string): string[] {
  return [...(capability.aspectRatioOptionsByResolution?.[resolution] || capability.aspectRatioOptions)];
}

export function isVideoCapabilityCombinationAllowed(capability: V2VideoCapabilityProfile, resolution: string, ratio: string): boolean {
  return capability.resolutionOptions.includes(resolution) && videoCapabilityAspectRatioOptions(capability, resolution).includes(ratio);
}

export function resolveVideoCapabilityResolution(capability: Pick<V2VideoCapabilityProfile, "resolutionOptions">,
  value: unknown): string | null {
  const requested = typeof value === "string" ? value.trim() : "";
  if (capability.resolutionOptions.includes(requested)) return requested;
  const matches = capability.resolutionOptions.filter(option => option.toLowerCase() === requested.toLowerCase());
  return matches.length === 1 ? matches[0] : null;
}

export function videoAudioReferencesAllowed(contract: V2PublicModelCapabilityContract, images: number, videos: number, audios: number): boolean {
  if (audios === 0) return true;
  if (contract.schema.constraints.some(item => item.kind === "requires_non_empty")) return images > 0;
  if (contract.schema.constraints.some(item => item.kind === "requires_any_non_empty")) return images + videos > 0;
  return true;
}
