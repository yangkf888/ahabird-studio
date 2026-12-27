import { readComicRunGoal } from './comic-run-goal.js'
import { comicSourceRecoveryMessage } from './comic-source-recovery-message.js'

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
const invalid = () => Object.assign(new Error('漫剧进度范围不正确。'), { code: 'CANVAS_DOCUMENT_VALIDATION_ERROR' })
const rank = { script: 0, subjects: 1, shots: 2 }
const boundedGoal = (episode, stopAfter) => ({ version: 1, scope: episode
  ? { kind: 'episode', episodeId: episode.id, expectedEpisodeRevisionId: episode.revisionId }
  : { kind: 'new_episode' }, stopAfter })
const receipt = (stage, row, episode) => row ? { stage, episodeId: episode.id,
  episodeRevisionId: row.adaptationEpisodeRevisionId ?? episode.revisionId, chapterId: episode.chapterId,
  extractionId: row.id, taskId: row.taskId, disposition: row.disposition, status: row.status, appliedAt: row.appliedAt ?? null } : null
// Studio resolves the project before passing in a single local revision snapshot.
// The core decision rules never start a task or mutate episode state.
export const createComicProjectProgress = ({ store }) => Object.freeze({
  read: ({documentId, episodeId = null, goal = null, effectiveEpisode = null}) => {
    if (!uuid(documentId) || episodeId !== null && !uuid(episodeId)) throw invalid()
    const selectedGoal = goal === null ? null : readComicRunGoal(goal)
    let targetRevisionId = null
    if (selectedGoal?.scope.kind === 'episode') {
      if (episodeId !== null && episodeId !== selectedGoal.scope.episodeId || effectiveEpisode !== null) throw invalid()
      episodeId = selectedGoal.scope.episodeId
      targetRevisionId = selectedGoal.scope.expectedEpisodeRevisionId
    } else if (selectedGoal?.scope.kind === 'new_episode') {
      if (effectiveEpisode) {
        if (!uuid(effectiveEpisode.episodeId) || !uuid(effectiveEpisode.episodeRevisionId) ||
          episodeId !== null && episodeId !== effectiveEpisode.episodeId) throw invalid()
        episodeId = effectiveEpisode.episodeId; targetRevisionId = effectiveEpisode.episodeRevisionId
      } else if (episodeId !== null) throw invalid()
    } else if (effectiveEpisode !== null) throw invalid()
    const facts = store.readComicProjectProgressFacts({documentId,episodeId})
    const episode = facts.episode
    if (episodeId !== null && episode?.id !== episodeId) throw Object.assign(new Error('漫剧剧集不可用。'), { code: 'CANVAS_DOCUMENT_NOT_FOUND' })
    const sources = { episodeRevisionId: episode?.revisionId ?? null,
      scriptDocumentStateVersion: facts.script?.stateVersion ?? null, subjectPlanStateVersion: facts.subjects?.stateVersion ?? null,
      shotPlanStateVersion: facts.shots?.stateVersion ?? null, scriptArtifactId: facts.source?.scriptArtifactId ?? null,
      scriptRevisionId: facts.source?.scriptRevisionId ?? null, previousMemoryId: facts.memory?.previous?.candidateId ?? null,
      currentMemoryId: facts.memory?.current?.candidateId ?? null }
    const canvas = { status: 'not_started', canvasDocumentId: null, sourceVersions: null, ...facts.canvas }
    const out = { version: 1, documentId, episode, sourceMode: facts.sourceMode ?? null, goal: selectedGoal, suggestedGoal: null,
      stage: selectedGoal?.stopAfter === 'memory' ? 'memory' : 'script', status: 'ready', goalReached: false, complete: false,
      nextAction: null, blockers: [], sources, candidate: null, retainedDraft: null, canvas }
    const done = () => ({ item: structuredClone(out) })
    const block = (code, message, suggestedGoal) => { out.status = 'blocked'; out.nextAction = null
      out.blockers.push({ code, message, ...(suggestedGoal ? { suggestedGoal } : {}) }); return done() }
    const generate = stage => {
      const goal = selectedGoal ?? boundedGoal(episode, stage)
      out.suggestedGoal = boundedGoal(episode, stage)
      out.nextAction = { kind: 'generate', stage, goal, message: episode
        ? `请处理第 ${episode.episodeIndex} 集的${({ script: '剧本', subjects: '主体', shots: '分镜', memory: '承接记忆' })[stage]}，严格使用本轮目标范围，候选完成后等待明确采用。`
        : '请按本轮目标准备新一集，先核对来源、风格和前集承接；候选完成后等待明确采用。' }
      return done()
    }
    const previousMemoryBlock = () => {
      const previous = facts.memory?.previousEpisode
      return block('NEEDS_PREVIOUS_MEMORY', '前集承接记忆缺失或来源已变化，请先整理并明确采用前集记忆。',
        previous?.scriptRevisionId ? boundedGoal(previous, 'memory') : undefined)
    }
    if (!episode) {
      if (facts.memory?.needsPrevious) return previousMemoryBlock()
      return generate('script')
    }
    if (targetRevisionId && targetRevisionId !== episode.revisionId) return block('EPISODE_REVISION_CHANGED', '本轮剧集修订已变化，请重新选择确切版本。')
    if (facts.sourceConflict) return block('EPISODE_SOURCES_CHANGED', facts.sourceConflict)
    const scriptReady = Boolean(facts.script && sources.scriptArtifactId && sources.scriptRevisionId)
    const subjectReady = Boolean(scriptReady && facts.subjects?.subjects.length && facts.subjects.confirmed &&
      facts.subjects.sourceScriptDocumentStateVersion === sources.scriptDocumentStateVersion)
    const shotReady = Boolean(subjectReady && facts.shots?.shots.length && facts.shotsAdopted &&
      facts.shots.sourceScriptDocumentStateVersion === sources.scriptDocumentStateVersion &&
      facts.shots.sourceSubjectPlanStateVersion === sources.subjectPlanStateVersion)
    const canRegenerate = (stage, resumeFailedShot = false) => scriptReady && !facts.memory?.needsPrevious &&
      !Object.values(facts.candidates ?? {}).some(row => row && !row.appliedAt &&
        (['queued', 'running'].includes(row.status) || row.status === 'success' && row.disposition === 'current')) &&
      (episode.episodeIndex === 1 || Boolean(facts.memory?.previous?.adoptedAt && facts.memory.previous.isCurrent)) &&
      (resumeFailedShot || stage !== 'shots' || !facts.sequence || facts.sequence.index === facts.sequence.count) &&
      (stage === 'memory' || facts.recoveryCanon?.ready === true &&
        (stage === 'subjects' || stage === 'shots' && subjectReady))
    const recoveryBlock = (code, message, stage, eligible = true) => {
      out.status = 'blocked'; out.goalReached = false; out.nextAction = null
      out.blockers.push({ code, message })
      if (eligible && stage !== 'memory' && facts.recoveryCanon?.ready === false && facts.recoveryCanon.blocker) {
        out.blockers.push({ ...facts.recoveryCanon.blocker })
      }
      if (eligible && canRegenerate(stage)) {
        const goal = boundedGoal(episode, stage)
        out.suggestedGoal = goal
        out.nextAction = { kind: 'regenerate_stage', stage, goal, message: comicSourceRecoveryMessage(stage, episode.episodeIndex) }
      }
      return done()
    }
    if (selectedGoal?.stopAfter === 'memory') {
      if (!scriptReady) return block('NEEDS_FORMAL_SCRIPT', '请先采用本集正式剧本；记忆目标不会补做剧本、主体或分镜。')
      if (facts.memory?.needsPrevious) return previousMemoryBlock()
      if (facts.memory?.candidate) {
        out.candidate = facts.memory.candidate; out.status = 'awaiting_adoption'
        out.nextAction = { kind: 'adopt', stage: 'memory', candidate: out.candidate }; return done()
      }
      if (facts.memory?.current?.adoptedAt && facts.memory.current.isCurrent) {
        out.candidate = facts.memory.current; out.goalReached = true; return done()
      }
      if (facts.memory?.stale) return recoveryBlock('MEMORY_SOURCES_CHANGED', '已保存记忆的来源已变化，请先核对原记忆和当前剧本。', 'memory')
      return generate('memory')
    }
    out.goalReached = Boolean(selectedGoal && ({ script: scriptReady, subjects: subjectReady, shots: shotReady })[selectedGoal.stopAfter])
    out.stage = !scriptReady ? 'script' : !subjectReady ? 'subjects' : 'shots'
    // A previous formal adoption does not settle a replacement that is already
    // running or awaiting review within this goal. Preserve its original Task
    // and recovery/adoption path before deciding that the stopping point is met.
    const replacement = ['script', 'subjects', 'shots'].find(stage => rank[stage] <= rank[out.stage] &&
      (!selectedGoal || rank[stage] <= rank[selectedGoal.stopAfter]) && facts.candidates?.[stage] && !facts.candidates[stage].appliedAt)
    if (replacement) { out.stage = replacement; out.goalReached = false }
    if (out.goalReached || selectedGoal && rank[out.stage] > rank[selectedGoal.stopAfter]) return done()
    const row = facts.candidates?.[out.stage]
    if (row && !row.appliedAt) {
      out.candidate = receipt(out.stage, row, episode)
      if (row.status === 'failed' && facts.retainedDraft?.recovery.sourceTaskId === row.taskId) out.retainedDraft = facts.retainedDraft
      if (row.disposition !== 'current' || row.adaptationEpisodeRevisionId && row.adaptationEpisodeRevisionId !== episode.revisionId) {
        return recoveryBlock('CANDIDATE_SOURCES_CHANGED', '已保存候选来源已变化，请查看原稿并核对，不能采用过期候选。', out.stage,
          row.status === 'success' || row.status === 'failed' && Boolean(out.retainedDraft))
      }
      if (['queued', 'running'].includes(row.status)) {
        out.status = 'waiting_task'; out.nextAction = { kind: 'observe', stage: out.stage, candidate: out.candidate }; return done()
      }
      if (row.status === 'failed') {
        out.suggestedGoal = selectedGoal ?? boundedGoal(episode, out.stage)
        if (facts.retainedDraft?.recovery.sourceTaskId === row.taskId) out.retainedDraft = facts.retainedDraft
        if (out.stage === 'shots' && facts.sequence && out.retainedDraft?.recovery.attempt >= 1 && canRegenerate('shots', true)) {
          out.status = 'blocked'
          out.nextAction = { kind: 'resume_sequence', stage: 'shots', goal: boundedGoal(episode, 'shots'),
            candidate: out.candidate, continueFromTaskId: row.taskId, retryShotIndex: facts.sequence.index }
          return done()
        }
        return recoveryBlock('CANDIDATE_FAILED', '原任务失败，已保存任务和草稿可供核对；请沿用原任务的结构修复入口。', out.stage,
          Boolean(out.retainedDraft && !out.retainedDraft.recovery.eligible && out.retainedDraft.recovery.attempt >= 1))
      }
      if (out.stage === 'shots' && facts.sequence?.index < facts.sequence?.count) {
        out.nextAction = { kind: 'resume_sequence', stage: 'shots', goal: selectedGoal ?? boundedGoal(episode, 'shots'),
          candidate: out.candidate, continueFromTaskId: row.taskId }; return done()
      }
      if (row.status === 'success') {
        out.status = 'awaiting_adoption'; out.nextAction = { kind: 'adopt', stage: out.stage, candidate: out.candidate }; return done()
      }
      return block('CANDIDATE_UNAVAILABLE', '当前候选状态不可用，请重新读取原任务。')
    }
    if (out.stage === 'subjects' && facts.subjects && !subjectReady) return recoveryBlock('SUBJECT_SOURCES_CHANGED', '主体计划未确认或与当前正式剧本不一致，请核对并确认原计划。', 'subjects')
    if (out.stage === 'shots' && facts.shots && (
      // Legal downstream owners can advance the plan version. Losing live rows
      // does not erase its adopted baseline; only an exact manual save overrides it.
      !facts.shots.shots.length && facts.shotAuthority?.kind !== 'manual_save' && row?.appliedAt)) {
      return block('SHOT_MATERIALIZATION_REQUIRED', '正式分镜尚未完整落地为执行镜头，请重新采用分镜或手工保存后继续。')
    }
    if (out.stage === 'shots' && facts.shots?.shots.length && !shotReady) return recoveryBlock('SHOT_SOURCES_CHANGED', '分镜与当前正式剧本、主体或完整采用回执不一致，请核对原计划。', 'shots')
    if (shotReady) return done()
    if (out.stage === 'script' && facts.script && !scriptReady) return block('SCRIPT_BINDING_UNAVAILABLE', '正式剧本绑定不完整，请核对原剧本来源。')
    if (facts.memory?.needsPrevious) return previousMemoryBlock()
    return generate(out.stage)
  }
})
