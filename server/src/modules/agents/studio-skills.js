// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import {
  builtinAgentSkillVersionFor,
  currentAgentSkillSpecs,
  currentBuiltinAgentSkillIds,
  publicAgentSkill,
} from "./agent-skill-spec.js"
import { recommendedSkills, skillSearchIndex } from "./agent-skill-recommendations.js"
import { skillTopics } from "./skill-library/skill-topics.js"

export const studioSkills = Object.freeze(
  currentAgentSkillSpecs
    .filter((spec) => currentBuiltinAgentSkillIds.has(spec.id))
    .map((spec) => publicAgentSkill(spec, builtinAgentSkillVersionFor(spec))),
)

const index = skillSearchIndex(studioSkills)
export const studioTopics = Object.freeze(
  skillTopics.map((topic) =>
    Object.freeze({
      title: topic.title,
      sections: topic.sections.length,
      methods: topic.sections.reduce(
        (n, section) => n + section.members.filter((id) => index.byId.has(id)).length,
        0,
      ),
    }),
  ),
)

export function searchStudioSkills(message) {
  if (typeof message !== "string" || !message.trim()) return []
  return recommendedSkills(index, { message: message.trim() })
}
