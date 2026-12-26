import { searchStudioSkills, studioSkills, studioTopics } from "../src/modules/agents/studio-skills.js"

const query = process.argv.slice(2).join(" ").trim()
if (query) {
  const results = searchStudioSkills(query)
  if (!results.length) console.log("没有找到匹配的方法，试试用简短的创作需求搜索。")
  for (const item of results) console.log(`${item.title}（${item.id}）\n  ${item.description}\n`)
} else {
  console.log(`AhaBird Studio · ${studioSkills.length} 个创作方法\n`)
  for (const topic of studioTopics) console.log(`${topic.title}　${topic.sections} 类 · ${topic.methods} 项`)
  console.log('\n本地检索示例  npm run skills -- "把小说改编成漫剧"')
}
