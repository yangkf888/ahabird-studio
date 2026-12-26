import type { CanvasCatalog } from "../canvas";

const canvasCatalog = {
  locale: "zh-CN",
  preserveServerMessages: true,
  dateLocale: "zh-CN",
  workspace: {
    ariaLabel: "无限画布", untitled: "未命名", stageLoading: "正在加载画布",
    saveStates: { loading: "加载画布", saving: "保存中", error: "保存失败", saved: "已保存" },
    renameProject: "重命名项目", projectName: "项目名称", nameGroup: "命名分组", defaultGroupTitle: (index) => `分组 ${index}`, create: "创建",
    saveTemplate: "保存为模板", groupName: "分组名称", save: "保存", cancel: "取消",
    templateNotices: {
      saveFailed: "保存模板失败，请先确认分组内有节点。",
      saved: (title) => `模板「${title}」已保存。`,
      inserted: (title) => `模板「${title}」已插入画布。`
    },
    batchDownloadNotices: {
      workspaceRequired: "请先打开本地工作空间再批量下载。", empty: "所选节点暂无可下载内容。",
      preparing: (count) => `正在打包 ${count} 个文件，请稍候…`,
      completed: (count) => `已打包下载 ${count} 个文件。`,
      localOnly: "本地节点未打包，请先保存为资产。",
      completedWithLocal: (count, skipped) => `已打包下载 ${count} 个文件。${skipped} 个本地节点未打包，请先保存为资产。`,
      failed: "批量下载失败，请稍后重试。"
    },
    videoToolNotices: {
      workspaceRequiredFrames: "请先打开本地工作空间再抽取视频帧。", chooseVideoFrames: "请选择已上传或已生成的视频后再抽帧。",
      extractingFrames: "正在抽取首尾帧...", noFrames: "视频抽帧没有返回可用图片。",
      extractedFrames: (count) => `已抽取 ${count} 张首尾帧。`, extractFramesFailed: "抽帧失败，请稍后再试。",
      workspaceRequiredAudio: "请先打开本地工作空间再分离音频。", chooseVideoAudio: "请选择已上传或已生成的视频后再分离音频。",
      separatingAudio: "正在分离视频音频...", noAudio: "分离音频没有返回可用音频。",
      separatedAudio: "已分离视频音频。", separateAudioFailed: "分离音频失败，请稍后再试。",
      firstFrame: "首帧", lastFrame: "尾帧", audioResult: "音频"
    },
    viralRemakeNotices: {
      workspaceRequired: "请先打开本地工作空间再生成复刻提示词。", connectVideo: "请先把视频源连接到文本节点后再复刻。",
      generating: "正在生成复刻提示词...", noPrompts: "复刻已返回，但没有可用提示词。",
      generated: (count) => `已生成 ${count} 个复刻提示词节点。`, failed: "生成复刻提示词失败，请稍后再试。",
      variantTitles: ["1:1复刻版", "类型强化版", "表达变体版"], resultTitle: (index) => `复刻提示词 ${index}`
    },
    assetNotices: {
      replacing: "正在替换素材...", uploading: "正在上传资产...", replaced: "素材已替换。",
      added: "上传资产已加入画布。", uploadFailed: "上传资产失败，请稍后重试",
      defaultTitles: { image: "图片资产", video: "视频资产", audio: "音频资产" }
    },
    derivedImageNotices: {
      cropping: "正在裁剪并保存图片到资产，请稍候…", cropped: "裁剪完成，图片已保存到资产。",
      annotating: "正在生成标注图片并保存到资产，请稍候…", annotated: "标注完成，图片已保存到资产。",
      splitting: (count) => `正在切分并保存 ${count} 张图片到资产，请稍候…`,
      split: (count) => `切分完成，${count} 张图片已保存到资产。`,
      savingCaptures: (count) => `正在保存 ${count} 张截图到资产，请稍候…`,
      savedCaptures: (count) => `${count} 张截图已保存到资产。`
    },
    editNotices: {
      undone: "已撤销上一步画布操作。", copied: (count) => `已复制 ${count} 个节点。`, pasted: (count) => `已粘贴 ${count} 个节点。`
    },
    textResultTitle: (sourceTitle) => sourceTitle ? `${sourceTitle} 结果` : "文本结果",
    projectNotices: {
      workspaceRequiredList: "请先打开本地工作空间再查看已保存项目。", listFailed: "项目列表加载失败，请稍后重试。",
      opening: (title) => `正在打开「${title}」...`, openFailed: "项目打开失败，请稍后重试。",
      workspaceRequiredRename: "请先打开本地工作空间再重命名画布项目。", renaming: (title) => `正在重命名「${title}」...`,
      renameFailed: "项目重命名失败，请稍后重试。", renameSuccess: "项目名称已保存。",
      workspaceRequiredDelete: "请先打开本地工作空间再删除画布项目。", deleting: (title) => `正在删除「${title}」...`,
      deletedWithNew: "项目已删除，已创建新画布项目。", deletedNeedsProject: "项目已删除，请新建或打开其他项目。",
      deleted: "项目已删除。", deleteFailed: "删除项目失败，请稍后重试。",
      workspaceRequiredNew: "请先打开本地工作空间再新建画布项目。", creating: "正在新建画布项目...", created: "新画布项目已创建。",
      createFailed: "新建项目失败，请稍后重试。", workspaceRequiredName: "请先打开本地工作空间再命名画布项目。",
      savingName: "正在保存项目名称...", saveNameFailed: "项目名称保存失败，请稍后重试。",
      workspaceRequiredSave: "请先打开本地工作空间再保存画布项目。", saving: "正在保存画布项目...", saved: "画布项目已保存。",
      saveFailed: "保存失败，请稍后重试。"
    }
  },
  nodeKinds: {
    text: { label: "文本", description: "提示词、笔记和脚本", baseTitle: "文本节点" },
    image: { label: "图片", description: "参考图或生成图片", baseTitle: "图片节点" },
    video: { label: "视频", description: "视频片段和生成动画", baseTitle: "视频节点" },
    audio: { label: "音频", description: "文字转语音与克隆音色配音", baseTitle: "音频节点" },
    director: { label: "3D 导演台", description: "角色走位、机位预演与分镜截图", baseTitle: "3D 导演台" },
    generation: { label: "生成", description: "图片或视频生成任务", baseTitle: "生成节点" },
    task: { label: "任务", description: "画布任务", baseTitle: "任务节点" },
    output: { label: "输出", description: "画布输出", baseTitle: "输出节点" }
  },
  promptConfigs: {
    text: { ariaLabel: "文本节点输入框", label: "文本内容", modeLabel: "文本", placeholder: "写下故事、场景、角色设定或短视频开场。" },
    image: { ariaLabel: "图片节点输入框", label: "提示词内容", modeLabel: "图片", placeholder: "描述画面主体、风格、构图、光线和关键细节。" },
    video: { ariaLabel: "视频节点输入框", label: "提示词内容", modeLabel: "视频", placeholder: "描述镜头运动、主体动作、节奏和前后变化。" },
    audio: { ariaLabel: "音频节点输入框", label: "合成文本", modeLabel: "语音合成", placeholder: "输入需要朗读的文本，音色与语速在参数中设置。" },
    generation: { ariaLabel: "生成节点输入框", label: "提示词内容", modeLabel: "生成", placeholder: "描述要生成的图片或视频任务。" }
  },
  promptComposer: {
    manualText: "自定义文本", createManualText: "创建自定义文本", estimating: "估算中", estimatePending: "待估算",
    currentModel: { image: "当前图片模型", video: "当前视频模型", audio: "当前音频模型" },
    defaultModel: { image: "默认图片模型", video: "默认视频模型", audio: "默认音频模型" },
    configuredModelFallback: "配置模型", modelSelection: (label) => `模型选择：${label}`,
    audioSummary: { simple: "简单", custom: "自定义", instrumental: "纯音乐", vocals: "含人声" },
    references: {
      kinds: {
        image: { label: "图片", description: "引用参考图" },
        video: { label: "视频", description: "引用参考视频" },
        audio: { label: "音频", description: "引用参考音频" }
      },
      connectedImage: "连接图片", connectedVideo: "连接视频", referenceImage: (index) => `参考图 ${index}`
    },
    storyboard: {
      title: "智能分镜", close: "关闭智能分镜", shot: (index) => `分镜${index}`, deleteShot: (index) => `删除分镜${index}`,
      shotPrompt: (index) => `分镜${index}提示词`, shotPlaceholder: "描述此镜头中你想表现的内容", shotDuration: (index) => `分镜${index}时长`,
      addShot: "添加分镜", totalDuration: (seconds) => `总时长 ${seconds}s`, closeAction: "关闭", save: "保存"
    },
    viralRemake: {
      types: { ugc: "UGC", ad: "广告", comic: "漫剧", other: "其他" }, clearTitle: "点击取消爆款复刻",
      activeAria: (type, duration) => `当前快捷：爆款复刻，${type}，${duration}，点击取消`,
      activeLabel: (type, duration) => `快捷：爆款复刻 · ${type} · ${duration}`, settings: "复刻参数设置", submitting: "复刻中",
      duration: (seconds) => `时长 ${seconds}s`, durationAria: "复刻视频时长"
    },
    modes: { text: "文本生成", image: "图片生成", video: "视频生成", audio: "音频制作", music: "音乐制作" },
    parameters: { image: "图片参数", video: "视频参数", audio: "音频参数" }, submitPrompt: "提交提示词"
  },
  generationNotices: {
    workspaceRequiredRun: "请先打开本地工作空间再运行画布节点。",
    storageRetentionExpired: "请确认本地素材目录可用，并检查磁盘剩余空间。",
    localStorageFull: "请检查本地磁盘剩余空间。",
    failed: {
      image: "图片节点生成失败，请稍后重试。", video: "视频节点生成失败，请稍后重试。",
      audio: "音频节点生成失败，请稍后重试。", text: "文本节点生成失败，请稍后重试。"
    },
    workspaceRequiredGroup: "请先打开本地工作空间再运行画布分组。", emptyGroup: "分组内没有可运行节点。",
    runningGroup: (title) => `正在运行分组「${title}」...`, completedGroup: (title) => `已按顺序运行分组「${title}」。`
  },
  taskErrors: {
    failed: {
      image: "图片节点生成失败，请调整参数或参考素材后重试。", video: "视频节点生成失败，请调整参数或参考素材后重试。",
      audio: "音频节点生成失败，请调整参数后重试。", text: "文本节点生成失败，请稍后重试。"
    },
    contentPolicy: "内容不符合要求，请修改提示词后重试。",
    referenceTooLarge: (limit) => limit ? `参考素材过大，请压缩到 ${limit} 以内后重试。` : "参考素材过大，请压缩后重试。",
    unsupportedReference: "参考素材格式不支持，请更换素材后重试。", transient: "当前服务繁忙，请稍后重试。"
  },
  textNode: {
    running: "正在生成文本...", emptyPrompt: "在节点下方写下故事、场景或角色设定",
    manualPlaceholder: "输入内容...", manualEditorAria: "编辑自定义文本",
    doubleClickToEdit: "双击编辑文本", editTextAria: "编辑文本", renameAria: (title) => `重命名 ${title}`,
    background: "背景色", backgroundAria: "设置文本背景色",
    backgroundOptions: { default: "跟随主题", teal: "青绿色", indigo: "靛蓝色", purple: "紫色", orange: "橙色", yellow: "黄色" },
    summary: "摘要", fullTextCharacters: (count) => `全文 ${count.toLocaleString()} 字`,
    referenceUnavailable: "文稿引用暂不可用，请重新读取项目。",
    loadingFullText: "正在读取完整正文…", fullTextLoadFailed: "全文读取失败，请重试。", retryFullText: "重新读取",
    manualActions: "自定义文本操作",
    copyManualText: "复制自定义文本", downloadManualText: "下载自定义文本",
    expandManualText: "展开自定义文本", expandResult: "展开文本节点结果", expand: "展开",
    closeExpandedEditor: "关闭展开编辑器", expandedEditorAria: (title) => `展开编辑 ${title}`,
    characterCount: (count) => `${count} 字`, actions: "文本操作",
    copyResult: "复制文本节点结果", copy: "复制", downloadResult: "下载文本节点结果", download: "下载",
    nodeAria: (title) => `文本节点 ${title}`, resultAria: "文本节点生成结果"
  },
  mediaNode: {
    status: {
      uploading: (progress) => typeof progress === "number" ? `上传中 ${progress}%` : "上传中",
      uploadUnconfirmed: "无法确认上传结果，可能已中断。请先在资产页查看是否已入库。",
      queued: "排队中", generating: (progress) => typeof progress === "number" ? `生成中 ${progress}%` : "生成中",
      savingResult: "正在保存结果",
      loadingPreview: "正在加载截图预览",
      loadingAudio: "正在读取音频…",
      stalePreview: "预览已失效，正在刷新...",
      previewUnavailable: "预览暂时无法加载",
      retryPreview: "重新加载预览"
    },
    actions: "媒体操作", replace: "替换素材", replaceTooltip: "替换素材", replaceAria: (title) => `替换素材 ${title}`,
    preview: "预览", previewTooltip: "打开预览", previewAria: "打开媒体结果",
    download: "下载", downloadTooltip: "下载素材", downloadAria: "下载媒体结果",
    panorama: { tools: "720° 全景工具", preview: "打开 720° 全景预览", captureCurrent: "当前视角截图", captureCardinal: "四大视角截图" },
    videoTools: {
      actions: "视频快捷操作", viralRemake: "爆款复刻", extractFrames: "抽帧", extractFramesTitle: "抽首尾帧",
      extractingFrames: "抽帧中", separateAudio: "分离音频", separatingAudio: "分离中"
    },
    imageTools: {
      actions: "图片快捷操作", gridSplit: "宫格切分", panoramaTitle: "720°全景图",
      shortcuts: {
        describe: { label: "反推", title: "反推提示词" }, "panorama-720": { label: "720° 全景", title: "生成 720° VR 全景图" },
        "grid-split": { label: "宫格切分", title: "宫格切分" }, crop: { label: "裁剪", title: "裁剪" }, annotate: { label: "标注", title: "标注/画笔涂抹" }
      },
      prompts: {
        describe: "请分析连接的图片，反推一段可直接用于 AI 图像或视频生成的中文提示词，包含主体、场景、构图、光线、风格和关键细节。",
        "panorama-720": "保持参考图中的场景、角色与美术风格一致。",
        "grid-split": "", crop: "", annotate: ""
      },
      gridOption: (count, dimensions) => `${count}宫格 (${dimensions})`
    }
  },
  mediaEditors: {
    crop: {
      editorAria: (title) => `裁剪 ${title}`, toolbar: "裁剪工具", tool: "裁剪", reset: "重置裁剪",
      saveAria: "保存裁剪", save: "保存", saving: "保存中", cancel: "取消裁剪", surface: "裁剪图片区域",
      moveFrame: "移动裁剪框", resizeFrame: (handle) => `调整裁剪框 ${handle}`
    },
    markup: {
      editorAria: (title) => `标注 ${title}`, toolbar: "标注工具", label: "标注", brush: "画笔", rectangle: "矩形",
      text: "文字", color: "颜色", brushSize: "笔刷大小", undo: "撤销上一步", save: "保存", saving: "保存中",
      cancel: "取消标注", surface: "标注画布", textInput: "标注文字"
    },
    preview: {
      dialogAria: "画布媒体预览", defaultTitle: "预览", download: "下载媒体结果",
      close: "关闭媒体预览", openingPanorama: "正在打开全景预览…", panoramaTitle: "全景图"
    },
    panorama: {
      viewerAria: (title) => `720° 全景预览 ${title}`, surface: "拖动查看全景图", loading: "正在载入全景图…",
      error: "当前图片无法载入全景预览", nodeHint: "拖动环视",
      hints: { current: "拖动到需要的镜头后，点击当前视角截图", cardinal: "调整俯仰和视角后，点击四大视角截图", default: "拖动环视 · 滚轮缩放" },
      controls: "全景预览控制", zoomIn: "放大全景", zoomOut: "缩小全景", reset: "重置全景视角",
      captureCurrent: "截取当前全景视角", captureCardinal: "截取四大全景视角", fullscreen: "全屏查看全景",
      readout: (yaw, pitch, fov) => `横 ${yaw}° · 纵 ${pitch}° · 视角 ${fov}°`,
      captureLabels: { front: "正面视角", right: "右侧视角", back: "背面视角", left: "左侧视角", current: "当前视角" },
      errors: {
        shaderCreate: "无法创建全景着色器", shaderCompile: "全景着色器编译失败", programCreate: "无法创建全景渲染程序",
        programLink: "全景渲染程序链接失败", textureCreate: "无法创建全景图纹理"
      }
    },
    workflow: {
      cropTitle: (sourceTitle) => `${sourceTitle} 裁剪`, markupTitle: (sourceTitle) => `${sourceTitle} 标注`,
      panoramaCaptureTitle: (sourceTitle, captureLabel) => `${sourceTitle} · ${captureLabel}`,
      capturedCurrent: "当前全景视角截图已保存到资产。", capturedCardinal: "正面、右侧、背面和左侧四个视角截图已保存到资产。"
    }
  },
  directorDesk: {
    dialog: {
      ariaLabel: "3D 导演台", loadingTitle: "正在加载 3D 导演台",
      loadingDescription: "首次打开需要初始化三维编辑器，请稍候…", iframeTitle: "3D 导演台编辑器",
      errorTitle: "3D 导演台加载失败", errorDescription: "编辑器未能完成加载，请重试或关闭后稍后再试。",
      retry: "重试", close: "关闭导演台"
    },
    node: {
      eyebrow: "AI 漫剧预演", defaultTitle: "3D 导演台", sceneSaved: "场景已保存", newScene: "新场景",
      backgroundConnected: "已连接背景", captures: (count) => `${count} 张截图`, open: "打开导演台"
    },
    captureTitle: (index) => `导演台截图 ${index}`
  },
  topBar: { projectName: "项目名称", renameProject: "重命名项目", openProject: "打开项目", newProject: "新建项目" },
  projects: {
    ariaLabel: "已保存项目", eyebrow: "项目", title: "已保存项目", refresh: "刷新",
    loading: "正在加载项目...", error: "项目列表加载失败，请稍后重试。", empty: "暂无已保存项目。",
    noUpdate: "暂无更新时间", open: (title) => `打开项目 ${title}`, actions: (title) => `项目操作 ${title}`,
    rename: (title) => `重命名项目 ${title}`, delete: (title) => `删除项目 ${title}`,
    renameShort: "重命名", deleteShort: "删除", deleteDialogTitle: "删除项目",
    deleteDescription: (title) => `确定删除「${title}」吗？这个操作不会影响本地当前未保存的画布草稿。`,
    cancel: "取消", confirmDelete: "删除"
  },
  toolRail: { ariaLabel: "画布工具", addNode: "添加节点", closePalette: "关闭节点面板", templates: "模板库" },
  palette: { chooseAsset: "从资产选择" },
  viewport: {
    ariaLabel: "画布工具区", fit: "适应视图", zoomOut: "缩小", zoomIn: "放大",
    showMiniMap: "显示小地图", hideMiniMap: "隐藏小地图", enableSnap: "开启对齐吸附", disableSnap: "关闭对齐吸附",
    showConnections: "显示连线", hideConnections: "隐藏连线",
    arrange: "整理画布", cutConnection: "剪断连接", shortcutGuide: "快捷操作说明", shortcuts: "快捷操作", closeShortcuts: "关闭快捷操作说明",
    shortcutGroups: [
      { title: "创建", items: [{ label: "添加节点", shortcut: "双击画布 / 底部工具条" }, { label: "节点重命名", shortcut: "双击节点名称" }, { label: "连接节点", shortcut: "拖拽连接点" }, { label: "框选节点", shortcut: "左键框选" }, { label: "创建分组", shortcut: "多选后点创建分组" }] },
      { title: "缩放", items: [{ label: "键盘", shortcut: "Q 缩小 / E 放大" }, { label: "适应画布", shortcut: "定位按钮" }, { label: "鼠标 / 触控板", shortcut: "Ctrl/Cmd + 滚轮" }] },
      { title: "移动画布", items: [{ label: "滚轮 / 触控板滚动", shortcut: "上下/左右移动" }, { label: "键盘移动", shortcut: "W / S / A / D" }, { label: "键盘 + 鼠标", shortcut: "空格键 + 鼠标左键" }, { label: "鼠标", shortcut: "中键拖拽" }, { label: "小地图", shortcut: "拖拽视窗" }] },
      { title: "其他", items: [{ label: "撤销", shortcut: "Ctrl/Cmd + Z" }, { label: "重做", shortcut: "Ctrl/Cmd + Shift + Z" }, { label: "复制节点", shortcut: "Ctrl/Cmd + C" }, { label: "粘贴节点", shortcut: "Ctrl/Cmd + V" }, { label: "删除所选", shortcut: "退格键" }] }
    ]
  },
  contextMenu: { ariaLabel: "画布右键菜单", title: "添加到此处", upload: "上传", node: {
    ariaLabel: "节点右键菜单", selectedNodes: (count) => `${count} 个节点`,
    preview: "预览", download: "下载", downloading: "下载中…", replace: "替换素材", addSubject: "添加到主体库", copyText: "复制文本", rename: "重命名",
    copy: "复制节点", copySelection: "复制所选节点", duplicate: "创建副本", duplicateSelection: "创建所选副本", paste: "粘贴",
    delete: "删除", deleteSelection: "删除所选节点"
  } },
  inspector: { ariaLabel: "节点检查器", titleField: "节点标题", nodeId: "节点 ID", mediaType: "媒体类型", status: "状态", eyebrow: "节点信息", emptyTitle: "选择节点", emptyDescription: "当前画布节点会在这里显示关键参数。" },
  templates: {
    ariaLabel: "模板库", eyebrow: "模板", title: "模板库", close: "关闭模板库", empty: "暂无模板。",
    summary: (nodes, edges) => `${nodes} 个节点 / ${edges} 条连接`, insert: (title) => `插入模板 ${title}`,
    delete: (title) => `删除模板 ${title}`, insertShort: "插入模板", deleteShort: "删除模板"
  },
  selection: { ariaLabel: "选中节点操作", createGroup: "创建分组", batchDownload: "批量下载", batchDownloading: "正在打包…" },
  connectionMenu: { ariaLabel: "引用该节点生成", title: "引用该节点生成" },
  groupDialog: { fieldLabel: "分组名称", save: "保存", cancel: "取消" },
  groupLayer: {
    frameAria: (title) => `画布分组 ${title}`, toolbarAria: (title) => `分组快捷菜单 ${title}`,
    run: "运行", runGroup: "运行分组", runAria: (title) => `运行分组 ${title}`,
    saveTemplate: "保存分组为模板", saveTemplateShort: "存模板", saveTemplateAria: (title) => `保存分组为模板 ${title}`,
    rename: "重命名", renameGroup: "重命名分组", renameAria: (title) => `重命名分组 ${title}`,
    copy: "复制", copyGroup: "复制分组", copyAria: (title) => `复制分组 ${title}`,
    batchDownload: "批量下载", batchDownloading: "正在打包…", batchDownloadAria: (title) => `批量下载分组 ${title}`,
    ungroup: "解除分组", ungroupAria: (title) => `解除分组 ${title}`
  }
} satisfies CanvasCatalog;

export default canvasCatalog;
