// Validate a durable continuation link under its caller's authenticated scope.
// This shared contract has no workflow or persistence dependencies.
export const assertAgentReplySource = (reply, executions, sessionId) => {
  const latest = executions.filter(run => run.sessionId === sessionId).at(-1)
  if (!latest || latest.id !== reply.executionId || latest.status !== "waiting_input" ||
    reply.stepId && !latest.steps?.some(step => step.id === reply.stepId)) {
    throw Object.assign(new Error("待补充的请求已经变化，请读取当前对话后继续。"), { code: "VALIDATION_ERROR", hostReject: true })
  }
}
