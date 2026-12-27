import { parseSubjectDocument, parseShotDocument } from "../modules/narrative/narrative-artifact-document.js"

// Both the reader and the canvas use the same canonical card boundaries.
// Free-form imports stay editable as one document when no cards are found.
export function comicCards({ stage, body }, duration) {
  if (stage === "subjects") {
    const parsed = parseSubjectDocument(body)
    return parsed.legacy.subject_cards_zh.map((s, i) => ({
      type: /场景|地点|scene/iu.test(s.subject_type)
        ? "scene"
        : /道具|物件|prop/iu.test(s.subject_type)
          ? "prop"
          : "character",
      name: s.name_zh,
      description: s.description_zh === "描述待补充" ? parsed.blocks[i].body : s.description_zh,
      prompt: s.prompt_zh === "提示词待补充" ? "" : s.prompt_zh,
    }))
  }
  if (stage === "shots") {
    const parsed = parseShotDocument(body)
    return parsed.legacy.shot_cards_zh.map((s, i) => ({
      type: "shot",
      number: s.shot_number,
      name: s.title_zh,
      duration: duration ?? parsed.blocks[i].duration_seconds,
      description:
        s.visual_task_zh ||
        parsed.blocks[i].body
          .split(/\n\s*[-*]?\s*(?:生成提示词|提示词|Prompt)[：:]/iu)[0]
          .replace(/^\s*[-*]?\s*(?:绑定主体|关联主体|主体|旁白\/对白|旁白|对白|声音)[：:].*$/gmu, "")
          .trim(),
      prompt: s.prompt_zh === "提示词待补充" ? "" : s.prompt_zh,
      narration: s.narration_zh,
      subjects: s.linked_subjects_zh,
    }))
  }
  return []
}
