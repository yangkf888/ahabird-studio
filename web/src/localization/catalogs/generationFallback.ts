import type { GenerationCatalog } from "./generation";

const generationCatalog = {
  taskPreview: {
    preserveServerMessages: true,
    previewCard: {
      kinds: { image: "图片", video: "视频", audio: "音频" },
      emptyPreview: "暂无预览",
      failedPreview: "生成失败",
      cancelledPreview: "任务已取消",
      select: "选择资产",
      deselect: "取消选择",
      pin: "收藏",
      unpin: "取消收藏",
      download: "下载",
      delete: "删除",
      failedTitle: "任务失败",
      failedMessage: "上游返回异常，请调整参数后重试。",
      retry: "修改并重试"
    },
    details: {
      close: "关闭详情",
      emptyPreview: "暂无可预览内容",
      creatorLabel: "制作",
      taskSubtitle: "任务详情",
      resultSubtitle: "生成结果详情",
      cancelledSubtitle: "已取消的任务",
      referencesTitle: "参考素材",
      referencesEmpty: "这条任务没有附带参考图或参考媒体。",
      promptTitle: "提示词",
      promptEmpty: "这条任务没有返回可复制的提示词。",
      copyPrompt: "复制提示词",
      copiedPrompt: "已复制提示词",
      share: "分享至灵感",
      shared: "已分享",
      shareAction: "分享",
      retry: "一键重做",
      variant: "AI 变体",
      download: "下载",
      copyId: "复制ID",
      copiedId: "已复制ID",
      showInspirationShare: false
    }
  },
  assetSelector: {
    uploadAccess: chineseUploadAccessCopy,
    title: "选择资产",
    close: "关闭资产选择器",
    tabs: { assets: "资产", upload: "本地上传" },
    sources: { all: "全部来源", uploaded: "上传资产", generated: "生成产出" },
    mediaTypes: { all: "全部类型", image: "图片", video: "视频", audio: "音频" },
    allFileTypes: "图片、视频和音频",
    filters: { type: "按类型筛选", source: "按来源筛选" },
    searchPlaceholder: "搜索资产名称...",
    search: "搜索",
    loadingAssets: "加载资产中...",
    emptyAssets: "未找到相关资产",
    loadingMore: "加载中...",
    loadMore: "加载更多",
    loadMoreGenerated: "加载更多生成产出",
    previousPage: "上一页",
    nextPage: "下一页",
    uploading: "正在上传文件...",
    uploadToLibrary: "上传成功后会自动加入资产并选中",
    uploadToEditor: "上传成功后将直接导入当前编辑区",
    chooseLocalFile: "点击选择本地文件",
    clear: "清空",
    cancel: "取消",
    confirm: "确认选择",
    uploadFailed: "上传资产失败，请稍后重试",
    loadFailed: "资产加载失败，请稍后重试",
    preserveServerMessages: true,
    entryLabel: (type, title) => `${type}素材：${title}`,
    sizeExceeded: (kind, limit) => kind === "audio"
      ? `参考音频不能超过 ${limit}，请压缩后再上传。`
      : kind === "video"
        ? `参考视频大小不能超过 ${limit}，请压缩后再上传。`
        : `参考图单图不能超过 ${limit}，请压缩后再上传。`,
    durationExceeded: (seconds) => `参考视频时长需小于 ${seconds} 秒，请裁剪后再上传。`,
    selectionLimitExceeded: (kind, limit) => limit === 0
      ? `${kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}参考素材已达到上限。`
      : `本次最多可添加 ${limit} 个${kind === "image" ? "图片" : kind === "video" ? "视频" : "音频"}参考素材。`,
    multiSelection: (count, limit) => limit === null
      ? `可按 Ctrl/Cmd 多选，当前已选 ${count} 个资产`
      : `可按 Ctrl/Cmd 多选，当前已选 ${count}/${limit} 个资产`,
    page: (current, total) => `第 ${current} / ${total} 页`,
    uploadSupport: (type, limit) => `支持 ${type} 文件${limit && limit > 1 ? `，本次最多可选 ${limit} 个` : ""}`,
    selectedCount: (count) => `已选 ${count} 个资产`,
    selectedSummary: (title, count) => `${title}${count > 1 ? ` 等 ${count} 个` : ""}`
  },
  generationDock: {
    ariaLabel: "工作台统一生成器",
    promptLabel: "提示词",
    modes: {
      video: "视频生成",
      image: "图片生成",
      audio: "音频制作",
      music: "音乐制作"
    },
    controls: {
      generationType: "切换生成类型",
      model: "选择模型",
      generationMode: "生成模式",
      reference: "引用参考素材"
    },
    generationModes: {
      speechClone: "语音克隆",
      simple: "简单模式",
      custom: "自定义模式",
      textToImage: "文生图片",
      imageToImage: "图生图片",
      textToVideo: "文生视频",
      imageToVideo: "图生视频",
      imageToVideoFrames: "图生视频 / 首尾帧",
      firstLastFrames: "首尾帧",
      referenceToVideo: "参考图生成视频",
      multimodalReference: "全能参考",
      multiImageReference: "多图参考",
      reference: "参考生成",
      edit: "视频编辑"
    },
    promptPlaceholders: {
      audio: "输入要合成为语音的文本…",
      musicSimple: "描述想要的曲风、情绪、节奏和使用场景…",
      musicCustom: "写下歌词、段落结构或完整的音乐创作要求…",
      image: "描述画面主体、风格、构图、光线和关键细节…",
      video: "描述镜头、主体动作、节奏、运镜和前后变化…"
    },
    parameters: {
      settings: "参数设置",
      video: "视频生成参数",
      image: "图片生成参数",
      audio: "音频制作参数",
      music: "音乐制作参数",
      simple: "简单",
      custom: "自定义",
      instrumental: "纯音乐",
      vocals: "含人声",
      empty: "当前模型没有额外参数",
      fields: {
        aspectRatio: "比例",
        resolution: "清晰度",
        duration: "视频时长"
      },
      advanced: {
        groups: {
          storyboard: "分镜设计",
          videoExtend: "视频续写",
          batch: "生成数量"
        },
        fields: {
          "aspect-ratio": "比例",
          resolution: "清晰度",
          duration: "视频时长",
          "storyboard-duration": "故事时长",
          "storyboard-ratio": "画面比例",
          "shot-duration": "时长",
          "extend-task-id": "原任务 ID",
          "extend-position": "起始位置",
          "extend-duration": "续写时长",
          "batch-mode": "任务模式",
          "batch-count": "批量数量",
          "sample-rate": "采样率",
          speed: "语速",
          gain: "音量",
          silence: "分句停顿",
          emotion: "情绪描述",
          "vocal-mode": "人声",
          style: "音乐风格",
          title: "标题",
          negative: "排除风格",
          "vocal-gender": "人声性别",
          "flex-fixed-lens": "固定镜头",
          "flex-generate-audio": "生成音频",
          "scene-shot-mode": "镜头模式",
          "motion-orientation": "驱动方式",
          "motion-mode": "输出规格",
          "wan-model": "模型版本",
          "happyhorse-audio-setting": "Audio"
        },
        options: {
          false: "关闭",
          true: "开启",
          single: "单张",
          batch: "批量",
          "image-quality:auto": "自动",
          "image-quality:low": "低",
          "image-quality:medium": "中",
          "image-quality:high": "高",
          "image-quality:xhigh": "超高",
          "image-quality:max": "最高",
          "scene-shot-mode:false": "单镜头",
          "scene-shot-mode:true": "多镜头",
          "vocal-mode:vocal": "含人声",
          "vocal-mode:instrumental": "纯音乐",
          "vocal-gender:auto": "自动",
          "vocal-gender:f": "女声",
          "vocal-gender:m": "男声",
          "motion-orientation:image": "图片驱动",
          "motion-orientation:video": "视频驱动",
          std: "标准",
          standard: "标准",
          pro: "高清",
          high: "高清"
        },
        placeholders: {
          "extend-task-id": "输入需要续写的视频任务 ID",
          emotion: "例如：开心、激动、沉稳",
          "emotion-reference": "已使用情感参考音频",
          style: "流派、情绪、乐器、节奏",
          title: "例如：Spring Lights",
          negative: "例如：Heavy Metal",
          "storyboard-scene": "描述镜头画面与动作"
        },
        shot: (index) => `镜头 ${index}`,
        deleteShot: (index) => `删除镜头 ${index}`,
        addShot: "新增镜头",
        totalDuration: (seconds) => `总时长 ${seconds}s`,
        accessDenied: "本地服务暂不支持批量提交。",
        elements: {
          title: "元素引用",
          shotTitle: (index) => `镜头 ${index} 元素`,
          close: "关闭元素弹窗",
          intro: (maxElements, minImages, maxImages) =>
            `在提示词或分镜提示词中使用 @element_name 引用元素；最多 ${maxElements} 个元素，每个元素 ${minImages}-${maxImages} 张图。`,
          add: "添加元素",
          empty: "需要角色、动物或物体引用时添加元素，然后在 prompt 中输入对应的 @名称。",
          fallbackName: (index) => `元素 ${index}`,
          remove: (name) => `移除 ${name}`,
          name: "名称",
          description: "描述",
          descriptionPlaceholder: "例如：一只金毛犬，毛发柔顺，动作活泼",
          referenceImages: "参考图",
          media: "媒体",
          addImages: "添加元素图片",
          imageRequirements: (minImages, maxImages, size) =>
            `JPG/PNG，至少 ${minImages} 张，最多 ${maxImages} 张，单图不超过 ${size}。`,
          noElements: "当前镜头还没有元素。",
          created: "已创建元素",
          maximum: (count) => `最多 ${count} 个元素。`,
          cancel: "取消",
          save: "保存",
          uploader: {
            uploading: "上传中...",
            uploaded: (count, limit) => limit === null ? `已上传 ${count}` : `已上传 ${count}/${limit}`,
            remove: "移除",
            removeMedia: "移除素材"
          }
        }
      }
    },
    references: {
      ariaLabel: "参考素材",
      audioAriaLabel: "参考音频",
      image: "图片",
      video: "视频",
      audio: "音频",
      firstFrame: "首帧",
      lastFrame: "尾帧",
      storyboard: "分镜图",
      speaker: "说话人参考",
      emotion: "情感参考",
      addPrefix: "添加",
      unsupportedPrefix: "当前模型不支持",
      replacePrefix: "替换",
      removePrefix: "删除",
      appendPrefix: "继续添加",
      countSuffix: "个",
      limitSuffix: "已达到上限",
    },
    imageShortcuts: {
      ariaLabel: "图片快捷指令",
      shortcutPrefix: "快捷：",
      currentStylePrefix: "，当前风格：",
      activePrefix: "当前快捷：",
      cancelTitle: "点击取消快捷指令",
      cancelSuffix: "，点击取消",
      shortcuts: {
        multiViewSubject: { label: "多视角", fullLabel: "多视角主体图", title: "生成主体设定板" },
        storyboardSheet: { label: "故事板", fullLabel: "分镜故事板", title: "生成单张分镜故事板" },
        productWhiteGrid: { label: "白底宫格", fullLabel: "宫格商品白底图", title: "生成商品白底宫格图" },
        panorama720: { label: "全景图", fullLabel: "720° 全景图", title: "生成全景图" }
      },
      styles: {
        auto: "自动匹配",
        ugc: "UGC真实",
        commercial: "广告商业",
        comic: "漫剧分镜",
        general: "通用分镜"
      }
    },
    sceneStatus: {
      video: {
        loadingTitle: "视频模型加载中",
        loadingDescription: "正在加载可用模型，请稍候。",
        missingTitle: "视频模型暂不可用",
        missingDescription: "当前暂无可用的视频模型，请稍后重试或联系客服。",
        emptyTitle: "视频暂无可用模型",
        emptyDescription: "当前暂无可用的视频模型，请稍后重试或联系客服。"
      },
      image: {
        loadingTitle: "图片模型加载中",
        loadingDescription: "正在加载可用模型，请稍候。",
        missingTitle: "图片模型暂不可用",
        missingDescription: "当前暂无可用的图片模型，请稍后重试或联系客服。",
        emptyTitle: "图片暂无可用模型",
        emptyDescription: "当前暂无可用的图片模型，请稍后重试或联系客服。"
      },
      audio: {
        loadingTitle: "语音模型加载中",
        loadingDescription: "正在加载可用模型，请稍候。",
        missingTitle: "语音模型暂不可用",
        missingDescription: "当前暂无可用的语音模型，请稍后重试或联系客服。",
        emptyTitle: "语音暂无可用模型",
        emptyDescription: "当前暂无可用的语音模型，请稍后重试或联系客服。"
      },
      music: {
        loadingTitle: "音乐模型加载中",
        loadingDescription: "正在加载可用模型，请稍候。",
        missingTitle: "音乐模型暂不可用",
        missingDescription: "当前暂无可用的音乐模型，请稍后重试或联系客服。",
        emptyTitle: "音乐暂无可用模型",
        emptyDescription: "当前暂无可用的音乐模型，请稍后重试或联系客服。"
      }
    },
    submit: {
      createTask: "创建任务",
      createBatch: "提交批量任务",
      audio: "生成音频",
      music: "生成音乐",
    },
    feedback: {
      preserveServerMessages: true,
      errorFallback: "操作失败，请检查参数后重试。",
      noticeFallback: "工作台已更新。",
      workspaceUnavailable: "工作空间未连接，无法继续操作。",
      accessDenied: "本地服务暂不支持此功能。",
      featureUnavailable: "该功能暂不可用。",
      invalidConfiguration: "参数配置异常，请刷新后重试。",
      uploadFailed: "上传失败，请稍后重试。",
      uploadMissingUrl: "上传成功但未返回 URL。",
      uploadSizeExceeded: (kind, limit) =>
        `${kind === "image" ? "参考图单图" : kind === "video" ? "参考视频" : "参考音频"}不能超过 ${limit}，请压缩后再上传。`,
      noAudioModel: "当前没有可用音频模型。",
      noMusicModel: "当前没有可用音乐模型。",
      submitFailed: "提交失败，请稍后重试。",
      audioSubmitFailed: "提交语音任务失败。",
      musicSubmitFailed: "提交音乐任务失败。",
      storyboardDurationMismatch: "分镜总时长需要与故事时长一致，不能大于或小于所选时长。",
      batchConfirmTitle: "确认批量提交",
      batchConfirmDescription: (count) => `将一次性创建 ${count} 条视频任务，是否继续？`,
      batchConfirmAction: "继续提交",
      cancel: "取消"
    },
    promptField: {
      defaultLabel: "提示词",
      noMentionMatches: "没有可用的参考素材匹配项",
      collapseEditor: "收起编辑器",
      collapse: "收起",
      expandedEditorPrefix: "大编辑器：",
      collapsePrompt: "收起提示词框",
      expandPrompt: "展开提示词框",
      enlargePrompt: "放大编辑提示词",
      expand: "展开",
      enlarge: "放大编辑",
      characterUnit: "字"
    }
  }
} satisfies GenerationCatalog;

export default generationCatalog;
import { chineseUploadAccessCopy } from "./uploadAccess";
