import { creativeAgentError, creativeAgentId } from "./creative-agent-contract.js"

export const readComicReply = value => {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 3 ||
    !["executionId", "stepId", "answers"].every(key => Object.hasOwn(value, key)) ||
    !Array.isArray(value.answers) || value.answers.length < 1 || value.answers.length > 4 ||
    value.answers.some(answer => typeof answer !== "string" || !answer.trim() || answer !== answer.trim() || answer.length > 1200)) throw creativeAgentError()
  return { executionId: creativeAgentId(value.executionId), stepId: creativeAgentId(value.stepId), answers: [...value.answers] }
}
export const formatComicAnswers = (questions, answers) => questions.map((question, index) =>
  `${question.title.replace(/[？?]+$/u, "")}：${answers[index].trim()}`).join("\n")
// Each answer is a separate instruction/data document. Never concatenate them
// before source/quote parsing: a label or unfinished fence ends at its answer.
export const comicCurrentRequests = ctx => ctx.comicClarification ? ctx.comicClarification.answers : [ctx.message]
export const comicPendingRequests = ctx => ctx.comicClarification ? ctx.comicClarification.pendingRequests : [ctx.message]
