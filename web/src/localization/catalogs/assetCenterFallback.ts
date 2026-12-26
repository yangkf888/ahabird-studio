import fallbackGenerationCatalog from "./generationFallback";
import type { AssetCenterCatalog } from "./assetCenter";

const assetCenterCatalog = {
  dateLocale: "zh-CN",
  filters: {
    types: { all: "全部类型", image: "图片", video: "视频", audio: "音频" },
    sources: { all: "全部来源", uploaded: "上传资产", generated: "生成产出" },
    favorites: { all: "收藏状态", favorited: "仅看收藏" }
  },
  controls: {
    searchPlaceholder: "按文件名、提示词或资源 ID 搜索",
    search: "搜索",
    upload: "上传资产",
    uploading: "正在上传",
    batch: "批量操作",
    exitBatch: "退出批量",
    refresh: { idle: "刷新", refreshing: "刷新中...", refreshed: "已刷新" }
  },
  selection: {
    selected: "已选",
    selectLoaded: "全选已加载",
    clear: "清空选择",
    download: "下载已选",
    downloading: "正在打包...",
    delete: "删除已选",
    deleting: "正在删除...",
    exit: "退出批量",
    hint: "点击卡片即可多选，批量下载会自动打包为 zip。"
  },
  states: {
    empty: "当前筛选条件下还没有可显示的资产。",
    loadingMore: "正在加载更多资产..."
  },
  card: {
    ...fallbackGenerationCatalog.taskPreview.previewCard,
    previewWaiting: "请求较多，稍后自动重试",
    retryPreview: "预览加载失败，点击重试"
  },
  preview: {
    showInspirationShare: false,
    preserveConfiguredLabels: true,
    sourceUploaded: "上传资产",
    sourceGenerated: "生成产出",
    createdBy: "制作",
    uploadedBy: "上传",
    saved: "已收藏",
    copiedPrompt: "已复制提示词",
    copyPrompt: "复制提示词",
    shared: "已分享",
    share: "分享至灵感",
    shareAction: "分享",
    save: "收藏",
    unsave: "取消收藏",
    download: "下载",
    delete: "删除",
    generatedTitle: "生成产出详情",
    assetTitle: "资产详情",
    generatedSubtitle: "生成结果详情",
    assetSubtitle: "资产预览",
    close: "关闭详情",
    emptyPreview: "暂无可预览内容",
    referencesTitle: "参考素材",
    assetReferencesTitle: "参考信息",
    generatedReferencesEmpty: "这条生成结果没有附带参考图或参考媒体。",
    assetReferencesEmpty: "当前资产没有关联的参考素材。",
    promptTitle: "提示词",
    outputInfoTitle: "产出信息",
    assetInfoTitle: "资产信息",
    generatedPromptEmpty: "这条生成结果没有返回可复制的提示词。",
    assetInfoEmpty: "当前资产没有可展示的附加信息。",
    referenceLabels: {
      image: "参考图",
      video: "参考视频",
      audio: "参考音频",
      input: "输入素材",
      storyboard: "分镜参考图",
      imageGroup: "参考图组",
      firstFrame: "首帧",
      lastFrame: "尾帧",
      element: "元素参考图"
    },
    info: { name: "名称", type: "类型", mime: "MIME", size: "大小", created: "创建时间", lastUsed: "最近使用" }
  },
  feedback: {
    uploadAccess: chineseUploadAccessCopy,
    preserveServerMessages: true,
    errorFallback: "资产操作失败，请稍后重试。",
    cancel: "取消",
    confirmDelete: "确认删除",
    confirmDeleteLinked: "仍然删除",
    subjectDeleteDescription: (names, associationCount, truncated) => `检测到 ${associationCount} 处主体关联：${names.join("、")}${truncated ? "等" : ""}。\n删除后，相关主体素材将无法使用。`,
    deletePreviewFailed: "无法确认资产是否关联主体，请刷新后重试。",
    deleteReferencesChanged: "关联主体再次变化，请重新操作并确认后再删除。",
    deleteTitle: "确认删除资产",
    deleteDescription: (name) => `确认删除资产 ${name} 吗？`,
    deleted: "资产删除成功",
    batchDeleteTitle: "批量删除资产",
    batchDeleteDescription: (count) => `确认删除已选 ${count} 条资产吗？`,
    batchDeleted: (count) => `已删除 ${count} 条资产`,
    batchDeleteFailed: "批量删除资产失败",
    batchDownloaded: (count) => `已开始下载 ${count} 条资产`,
    batchDownloadFailed: "批量下载资产失败",
    uploadSucceeded: (count) => `上传成功，已加入资产（${count} 个）`,
    workspaceDownloadUnavailable: "工作空间未连接，无法下载资产",
    downloadFailed: "下载资产失败",
    saved: "已收藏该生成产出",
    unsaved: "已取消收藏",
    saveFailed: "更新收藏状态失败"
  }
} satisfies AssetCenterCatalog;

export default assetCenterCatalog;
import { chineseUploadAccessCopy } from "./uploadAccess";
