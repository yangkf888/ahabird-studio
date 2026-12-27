import { parseProviderDocumentJson } from "../shared/parse-provider-document-json.js"

// A transport envelope is never manuscript text. In particular an unfinished
// json fence must not fall through to the plain-text compatibility path.
export function writingContent(raw) {
  const match = /^\x60{3}(json|markdown|md|text)?[ \t]*\r?\n([\s\S]*?)\r?\n?\x60{3}$/iu.exec(raw)
  const body = (match?.[2] ?? raw).trim()
  if (!body || (!match && /\x60{3}json\b/iu.test(body))) throw new TypeError("Invalid document envelope")
  if (/^[{\[]/u.test(body) || match?.[1]?.toLowerCase() === "json")
    return { document: parseProviderDocumentJson(body, { repair: true }) }
  return { body }
}
