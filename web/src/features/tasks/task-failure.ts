export const TASK_FAILURE_COPY = {
  TASK_RESULT_UNRECOVERABLE: "本次生成中断，请先核对服务商记录，避免重复提交。",
  CONTENT_REJECTED: "输入内容或生成结果未通过内容审核，请调整提示词或参考素材后重试。",
  COPYRIGHT_REJECTED: "输入素材或生成内容涉及版权限制，未能完成生成，请调整提示词或更换参考素材后重试。",
  REFERENCE_MISMATCH: "提示词中的参考素材标签与已添加素材不匹配，请核对 @ 引用并重新选择对应素材后重试。",
  REFERENCE_MISSING: "缺少必需的参考素材，或引用的素材不存在，请重新添加素材并核对提示词中的 @ 引用。",
  REFERENCE_LIMIT_EXCEEDED: "参考素材数量超过当前模型限制，请减少图片、视频或音频后重试。",
  PROMPT_TOO_LONG: "提示词超过当前模型的长度限制，请精简提示词后重试。",
  PROMPT_REQUIRED: "提示词不能为空，请填写生成内容后重试。",
  REFERENCE_TOO_LARGE: "参考素材超过模型支持的大小或时长限制，请压缩或缩短素材后重试。",
  REFERENCE_UNREADABLE: "参考素材无法读取或格式不受支持，请重新上传符合要求的素材。",
  REFERENCE_PROCESSING_TIMEOUT: "参考素材处理超时，请重新上传素材后重试。",
  REFERENCE_PREPARATION_FAILED: "参考素材处理失败，请重新上传素材后重试。",
  INVALID_PARAMETERS: "请核对模型 ID、生成模式与输入参数是否匹配。",
  GENERATION_TIMEOUT: "生成处理超时，未获得可用结果，请稍后重试。",
  SERVICE_BUSY: "生成服务繁忙或请求过于频繁，请稍后重试。",
  SERVICE_CONFIGURATION_ERROR: "请检查模型服务地址、密钥和服务商可用额度。",
  MODEL_UNAVAILABLE: "当前模型暂不可用，请在模型设置中检查可用模型列表。",
  SERVICE_ACCESS_DENIED: "模型服务拒绝访问，请核对密钥与所选模型。",
  SERVICE_UNAVAILABLE: "生成服务暂时不可用，请稍后重试或更换模型。",
  REQUEST_REJECTED: "生成服务拒绝了本次请求，请核对输入和模型设置。",
  PROVIDER_REJECTED: "模型服务未完成请求，请在服务商处核对记录。",
  REQUEST_FAILED: "生成请求未能提交，请检查模型和接口设置。",
  GENERATION_FAILED: "生成未完成，请在任务中心核对详情。",
  MEDIA_DELIVERY_FAILED: "生成结果保存失败，请检查本地磁盘空间和文件权限。",
  MANUAL_REVIEW: "请在模型服务商处核对任务结果，避免重复提交。",
  UNKNOWN: "任务失败，请在任务中心和服务商处检查记录。"
} as const;

export type TaskFailureCode = keyof typeof TASK_FAILURE_COPY;
export type V2TaskFailure = Readonly<{ code: TaskFailureCode; message: string }>;

// The server removes the task's private identities before issuing this copy.
// This boundary validates its public shape; it never accepts raw diagnostics.
export const isPublicProviderFailureMessage = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length > 320 || value !== value.trim() ||
    !value.startsWith("生成失败：") || !value.slice(5).trim()) return false;
  return !/[\p{Cc}\p{Cf}<>{}[\]`]/u.test(value) &&
    !/\b[a-z][a-z0-9+.-]{1,20}:(?:\/\/|[a-z])|\bwww\.|\b(?:[a-z0-9-]+\.)+[a-z]{2,63}\b|[^\s@]+@[^\s@]+/iu.test(value) &&
    !/\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:[a-f0-9]{0,4}:){2,}[a-f0-9]{0,4}\b/iu.test(value) &&
    !/\b(?:Bearer|Basic)\s+|\bsk-[a-z0-9_-]{8,}|\beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+|[a-z0-9+/_=-]{32,}/iu.test(value) &&
    !/\b(?:api[-_ ]?key|authorization|password|passwd|secret|(?:access|refresh|session|security)[-_ ]?token|token|credential|cookie|signature|private[-_ ]?key)\s*[:=]/iu.test(value) &&
    !/\b(?:\w*Error\s*:|traceback|stack\s*trace)|\bat\s+[\w$.]+\s*\(|\/(?:srv|var|home|Users|app|workspace)\/|\b[a-z]:[\\/]/iu.test(value) &&
    !/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+_*\b/u.test(value);
};

export const readTaskFailure = (value: unknown): V2TaskFailure => {
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype ||
    Reflect.ownKeys(value).length !== 2 || !Object.hasOwn(value, "code") || !Object.hasOwn(value, "message")) {
    throw new TypeError("Invalid task failure");
  }
  const reason = value as Record<string, unknown>;
  if (typeof reason.code !== "string" || !Object.hasOwn(TASK_FAILURE_COPY, reason.code) ||
    (reason.code === "PROVIDER_REJECTED" ? !isPublicProviderFailureMessage(reason.message)
      : reason.message !== TASK_FAILURE_COPY[reason.code as TaskFailureCode])) throw new TypeError("Invalid task failure");
  return Object.freeze({ code: reason.code as TaskFailureCode, message: reason.message as string });
};
export const taskFailureMessage = (failure: V2TaskFailure | undefined, manualReview = false) =>
  failure?.code === "PROVIDER_REJECTED" && isPublicProviderFailureMessage(failure.message)
    ? failure.message : TASK_FAILURE_COPY[failure?.code ?? (manualReview ? "MANUAL_REVIEW" : "UNKNOWN")];

// Canvas stores this already-public copy with the node for restoration.
export const localizeTaskFailureMessage = (message: string): string | undefined =>
  isPublicProviderFailureMessage(message) ? message : Object.values(TASK_FAILURE_COPY).find(copy => copy === message);
