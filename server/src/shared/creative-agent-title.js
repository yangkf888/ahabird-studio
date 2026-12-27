// Agent messages may contain paragraphs; project and generation titles are
// separate single-line fields. The limit counts UTF-16 units without splitting characters.
export const creativeAgentProjectTitle = (value, maximum = 200) => {
  const singleLine = Array.from(String(value ?? "")).map(character => {
    const point = character.codePointAt(0)
    return point <= 31 || point === 127 ? " " : character
  }).join("").replace(/\s+/gu, " ").trim()
  let title = ""
  for (const character of singleLine) {
    if (title.length + character.length > maximum) break
    title += character
  }
  return title.trim() || "新的创作"
}
