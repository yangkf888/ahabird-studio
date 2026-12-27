import {
  directorRevisions,
  loadNarrativeRuntimeSkillPackages,
} from "../modules/structured-generation/narrative-runtime-methods.js"

export function writingOptions() {
  const methods = loadNarrativeRuntimeSkillPackages()
  const variants = (stage) =>
    methods.find((m) => m.stage === stage && m.revision === directorRevisions[stage]).variants
  const script = variants("script"),
    subjects = variants("subject"),
    shots = variants("shot")
  const options = (source) =>
    Object.entries(source).map(([value, item]) => ({
      value,
      label:
        item.label ||
        String(item)
          .split(/[。\n]/u)[0]
          .replace(/^(题材模板|提炼方式)：/u, ""),
    }))
  return {
    genre: options(script.genres),
    extractionMode: options(script.modes),
    subjectTemplate: options(subjects.templates),
    preset: options(subjects.styles),
    density: options(subjects.densities),
    rerun: options(subjects.rerunModes),
    shotTemplate: options(shots.templates),
    pacing: options(shots.pacingLabels),
    ratios: shots.ratios,
  }
}
