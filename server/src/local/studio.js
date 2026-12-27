import { createReferenceUploads } from "./reference-uploads.js"
import { createProvider } from "./provider.js"
import { createPersonalSkills } from "./personal-skills.js"
import { createIdeas } from "./ideas.js"
import { createAdaptations } from "./adaptation.js"
import { createDirectorScenes } from "./director.js"
import { createVoices } from "./voices.js"
import { sendToCanvas } from "./to-canvas.js"
import { problem } from "./errors.js"

import { exchangeMethods } from "./methods/packages.js"
import { checkScripts } from "./methods/scripts.js"
import { normalizeLibrary } from "./methods/catalog.js"
import { createJobs } from "./jobs.js"
import { createWorkspace } from "./work.js"
import { createModels } from "./models.js"
import { readableArticle } from "./novel-result.js"
import { comicCards } from "./comic-cards.js"
export function extendStudio(db, library, options = {}) {
  const models = createModels(db)
  const objectStorage = createReferenceUploads(db, library, models, options)
  const personalSkills = createPersonalSkills(db)
  const work = createWorkspace(db, library, personalSkills)
  const adaptation = createAdaptations(db, work)
  const scenes = createDirectorScenes(db, work)
  const voices = createVoices(db, library, models)
  const jobs = createJobs(
    db,
    library,
    models,
    work,
    createProvider(fetch, { objectStorage }),
    voices,
    objectStorage,
    adaptation.sources,
  )
  const ideas = createIdeas(db, library, jobs)
  return {
    work,
    models,
    jobs,
    dispose: () => jobs.close(),
    async route(context) {
      const { path, method, read, body } = context
      if (context.area === "object-storage") return objectStorage.handle(context)
      if (["jobs", "generations", "tasks"].includes(context.area)) return jobs.handle(context)
      if (context.area === "skills") return personalSkills.handle(context)
      if (context.area === "inspiration") return ideas(context)
      if (context.area === "director") return scenes(context)
      if (path === "/api/voice-clones") return voices.handle(context)
      if (
        context.area === "work" &&
        method === "POST" &&
        ["canvas", "deploy", "proposals"].includes(context.action)
      )
        return sendToCanvas(context)

      if (context.area === "work") {
        if (method === "POST" && context.action === "novel-intake")
          problem("写作助手已更新，请刷新页面后从对话框继续。", 409)
        if (method === "POST" && context.action === "adapt") return adaptation.adapt(context)
        const result = work.handle(context)
        if (read && context.action && result?.stage) {
          const article = readableArticle(work, context.id, result)
          if (["subjects", "shots"].includes(article.stage)) {
            const source = work
              .list(context.id)
              .find((r) => r.chapter === article.chapter && r.adopted && r.stage === "source")
            const duration =
              source && work.writingData(context.id, source.id)?.episode?.plan.shotDurationSeconds
            return { ...article, cards: comicCards(article, duration) }
          }
          return article
        }
        if (read && !context.action) {
          if (result.project.projectType === "novel") {
            result.adaptations = adaptation.targets(context.id)
            result.novel = jobs.novel(result.project, result.revisions)
          }
          if (result.project.projectType === "comic") {
            result.sources = adaptation.sources(context.id)
            result.comic = jobs.comic(result.project, result.revisions, result.sources)
          }
          result.active = jobs.active(context.id)
        }
        return result
      }
      if (path === "/api/models" && read) return models.catalog()
      if (path === "/api/settings" && read) return models.settings()
      if (path === "/api/settings/methods" && method === "POST") return exchangeMethods(models, body)
      if (path === "/api/settings" && method === "PUT") {
        if (body.callProfiles) {
          models.checkVersion(body.version)
          await checkScripts(normalizeLibrary(body).callProfiles)
        }
        return models.save(body)
      }
      if (path === "/api/settings/connect" && method === "POST") return models.connect(body)
      if (path === "/api/settings/transfer" && method === "POST") return models.transfer(body)
      if (path === "/api/settings/discover" && method === "POST") return models.discover(body)
    },
  }
}
