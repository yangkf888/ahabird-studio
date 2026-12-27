export const comicSourceRecoveryMessage = (stage, episodeIndex) => stage === "memory"
  ? `请按当前正式剧本重新整理第 ${episodeIndex} 集承接记忆，仅生成新的候选，完成后等待明确采用。`
  : stage === "subjects" ? `请按当前正式剧本重新提炼第 ${episodeIndex} 集的完整主体与场景，生成新候选后等待明确采用。`
    : stage === "shots" ? `请按当前正式剧本和已确认主体重新提炼第 ${episodeIndex} 集的完整分镜，生成新候选后等待明确采用。` : null
