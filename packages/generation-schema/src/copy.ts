export const GENERATION_COPY = {
  primaryTools: {
    video: "视频生成",
    image: "图片生成",
    prompt: "自定义智能体",
    character: "Sora 2 角色"
  },
  tools: {
    soraSeries: "Sora 系列",
    soraStable: "Sora 2 稳定版",
    soraStoryboard: "Sora 2 分镜版",
    seedanceVideo: "Seedance",
    klingVideo: "Kling 3.0",
    grokVideo: "Grok 视频",
    happyHorseVideo: "HappyHorse",
    geminiOmniVideo: "Gemini Omni",
    veoVideo: "VEO 3.1",
    wan27Video: "Wan 2.7",
    motion: "动作模仿",
    avatar: "数字人",
    imageNano: "Nano Banana",
    imageNanoEdit: "Nano Banana Edit",
    imageNanoPro: "Nano Banana Pro",
    imageNano2: "Nano Banana 2",
    imageGptImage2: "GPT Image 2",
    imageSeedreamLite: "Seedream 5.0",
    character: "Sora 2 Characters Pro"
  },
  labels: {
    motionImageDrive: "图片驱动",
    motionVideoDrive: "视频驱动",
    soraCharacter: "Sora 2 角色",
    promptOptimize: "自定义智能体",
    prompt: "提示词",
    genericImageLabel: (label: string, limit?: number | null) => {
      const parsedLimit = Number(limit);
      return Number.isFinite(parsedLimit) && parsedLimit > 0
        ? `${label}（最多 ${Math.floor(parsedLimit)} 张）`
        : label;
    }
  },
  media: {
    emptyUrl: "媒体地址为空",
    unreadableDuration: "无法读取媒体时长",
    loadFailed: "媒体加载失败"
  },
  status: {
    total: "全部",
    running: "进行中",
    queued: "排队中",
    failed: "失败",
    refresh: "刷新"
  },
  notices: {
    videoParamsAutoSwitch: "当前视频参数会随所选模型自动适配，切换后可直接查看对应配置。",
    imageParamsAutoSwitch: "当前图片参数会随所选模型自动适配，切换后可直接查看对应配置。",
    uploading: "上传中...",
    validatingDuration: "正在校验上传素材时长...",
    characterCopied: "角色名已复制",
    taskCreated: "任务已创建",
    batchCompleted: "批量提交完成",
    replayHydrated: (source: "task-record" | "viral-remake", intent: "redo" | "variant", matched: boolean) => {
      if (intent === "variant") {
        if (source === "viral-remake") {
          return matched
            ? "已从爆款复刻带入提示词草稿，可直接去工作台继续生成。"
            : "已尽量带入爆款复刻草稿，请确认模型与参数后再提交。";
        }
        return matched
          ? "已生成变体草稿，原档不会被覆盖。"
          : "已尽量生成变体草稿，请确认模型与参数后再提交。";
      }
      return matched
        ? "已回填原任务配置，可直接重做。"
        : "已尽量回填原任务配置，请确认模型与参数后再提交。";
    }
  },
  validation: {
    motionDurationUnreadable: (driveMode: string, limitSeconds: number) =>
      `动作模仿素材时长校验失败：无法读取参考视频时长。驱动模式：${driveMode}；允许上限：${limitSeconds} 秒。`,
    motionDurationExceeded: (currentSeconds: string, limitSeconds: number, driveMode: string) =>
      `动作模仿素材时长超限：当前时长 ${currentSeconds} 秒；允许上限 ${limitSeconds} 秒；驱动模式 ${driveMode}。`,
    avatarDurationUnreadable: (limitSeconds: number) =>
      `数字人音频时长校验失败：无法读取配音音频时长。允许上限：${limitSeconds} 秒。`,
    avatarDurationExceeded: (currentSeconds: string, limitSeconds: number) =>
      `数字人音频时长超限：当前时长 ${currentSeconds} 秒；允许上限 ${limitSeconds} 秒。`
  },
  upload: {
    workspaceUnavailable: "工作空间未连接，无法上传",
    failedWithStatus: (status: number) => `上传失败（${status}）`,
    missingUrl: "上传成功但未返回 URL",
    failed: "上传失败"
  },
  taskCreate: {
    title: "任务创建",
    batchMode: "批量模式",
    batchCount: (count: number) => `生成数量 ${count}（Batch Size）`,
    batchResult: (successCount: number, failureCount: number) =>
      `批量提交完成：成功 ${successCount} 条，失败 ${failureCount} 条。`,
    batchFailureItem: (index: number, error: string) => `任务 #${index + 1}: ${error}`,
    submitBatch: "提交批量任务",
    submitSingle: "创建任务",
    queueLocked: (limit: number) =>
      `当前视频活跃任务已达 ${limit} 条，按钮已锁定。请等待活跃任务减少后再试。`,
    queueSummary: (activeCount: number, submitCount: number, limit: number) =>
      `当前活跃 ${activeCount} 条，本次提交 ${submitCount} 条，合计将超过上限 ${limit} 条。`,
    workspaceUnavailable: "工作空间未连接，无法提交",
    validatingDurationPending: "正在校验上传素材时长，请稍后再创建任务。",
    queueOverflow: (activeCount: number, submitCount: number, limit: number) =>
      `当前视频活跃任务 ${activeCount} 条，本次提交 ${submitCount} 条，超过上限 ${limit} 条，请降低批量数量或等待活跃任务完成后再试。`,
    cooldown: (waitSeconds: number) => `防误触保护：请等待 ${waitSeconds} 秒后再提交。`,
    invalidJsonFix: "参数配置异常，请刷新后重试",
    invalidJsonSubmit: "JSON 不合法，无法提交",
    veoFirstFrameRequired: "VEO 首尾帧模式至少需要上传首帧。",
    referenceMediaRequired: "当前生成模式至少需要上传一个参考素材。",
    storyboardDurationMismatch: "分镜总时长需要与故事时长一致，不能大于或小于所选时长。",
    batchConfirmTitle: "确认批量提交",
    batchConfirmDescription: (count: number) => `将一次性创建 ${count} 条视频任务，是否继续？`,
    batchConfirmAction: "继续提交",
    cancelAction: "取消",
    createdNotice: (ids: string[]) =>
      ids.length ? `任务已创建：${ids.slice(0, 3).join(", ")}` : "任务已创建",
    batchCreatedNotice: (count: number, hasIds: boolean) =>
      hasIds ? `批量提交完成：已创建 ${count} 条任务` : "批量提交完成",
    submitFailed: "提交失败"
  },
  actions: {
    downloadFailed: "下载失败",
    importFailed: "导入资产失败",
    copyFailed: "复制失败",
    copyCharacterFailed: "复制角色名失败",
    redoUnavailable: "当前任务缺少可回填的配置，暂时无法一键重做",
    redoFailed: "一键重做失败",
    deleteCharacterTitle: "删除角色记录",
    deleteCharacterDescription: "删除后不可恢复，这条角色任务会从角色库中移除。",
    deleteCharacterConfirm: "确认删除",
    deleteCharacterSuccess: "角色记录已删除",
    deleteCharacterFailed: "删除角色失败"
  },
  routes: {
    defaultVideoChannel: "默认视频通道",
    defaultImageChannel: "默认图片通道",
    model: "模型",
    notConfigured: "未配置",
    unset: "未设置"
  },
  schema: {
    storyboardAspectPortrait: "竖屏（9:16）",
    storyboardAspectLandscape: "横屏（16:9）",
    videoQualityStandard: "标清",
    videoQualityHigh: "高清",
    googleSearchOff: "关闭",
    googleSearchOn: "开启",
    field: {
      duration: "时长",
      aspectRatio: "画面比例",
      videoQuality: "清晰度",
      resolution: "分辨率",
      outputFormat: "输出格式",
      quality: "质量",
      googleSearch: "联网搜索",
      grokMode: "Grok 模式",
      characterOrientation: "角色朝向",
      characterOrientationPlaceholder: "例如 image / video",
      nFrames: "分镜帧数",
      nFramesPlaceholder: "例如 10",
      sourceTaskId: "来源任务 ID",
      sourceTaskIdPlaceholder: "填写官方 task id",
      timestampsStart: "开始时间",
      timestampsEnd: "结束时间",
      safetyInstruction: "安全约束（可选）",
      safetyInstructionPlaceholder: "例如：不包含暴力、政治或酒精内容。"
    },
    upload: {
      referenceImage: "上传参考图",
      chooseReferenceImage: "选择参考图",
      storyboardReferenceImageUrl: "分镜参考图 URL",
      uploadStoryboardReferenceImage: "上传分镜参考图",
      sourceImageUrl: "来源图片 URL",
      uploadSourceImage: "上传来源图片",
      referenceVideoUrl: "参考视频 URL",
      uploadReferenceVideo: "上传参考视频",
      avatarImageUrl: "数字人形象 URL",
      uploadAvatarImage: "上传数字人形象",
      dubbingAudioUrl: "配音音频 URL",
      uploadDubbingAudio: "上传配音音频"
    },
    veo: {
      textToVideo: "文生视频",
      firstLastFramesToVideo: "首尾帧生成视频",
      referenceToVideo: "参考图生成视频",
      modelFast: "Veo 3.1 Fast",
      generationMode: "生成模式",
      modelVersion: "模型版本",
      frameRatio: "画面比例",
      firstAndLastFrame: "首帧 / 尾帧",
      firstFrame: "首帧",
      uploadFirstFrame: "上传首帧",
      lastFrame: "尾帧",
      uploadLastFrameOptional: "上传尾帧（可选）",
      referenceUploadLabel: "参考图上传（最多 3 张）"
    },
    motion: {
      sourceImage: "来源图片",
      chooseSourceImage: "选择来源图片",
      sourceImageHelper: "上传或选择一张源图片。",
      referenceVideo: "参考视频",
      chooseReferenceVideo: "选择参考视频",
      referenceVideoHelper: "上传参考动作视频，系统会按驱动方式限制时长。",
      orientation: "驱动方式",
      outputSpec: "输出规格",
      modelLabel: "动作模仿",
      imageDrive10s: "图片驱动（10 秒）",
      videoDrive30s: "视频驱动（30 秒）"
    },
    avatar: {
      driveAudio: "驱动音频",
      chooseAudio: "选择音频",
      imageLabel: "数字人形象",
      chooseImage: "选择形象图",
      imageHelper: "上传一张清晰的人像或角色立绘。",
      audioDurationHelper: "驱动音频最长 15 秒。",
      modelVersion: "模型版本",
      standard: "标准",
      pro: "专业",
      standardLabel: "数字人标准",
      proLabel: "数字人专业"
    },
    grok: {
      videoLabel: "Grok 视频"
    },
    sora: {
      standard: "Sora 2 标准",
      stable: "Sora 2 稳定版",
      storyboard: "Sora 2 分镜版",
      stablePro: "Sora 2 稳定 Pro"
    },
    image: {
      nanoStandard: "Nano Banana 标准"
    }
  }
} as const;
