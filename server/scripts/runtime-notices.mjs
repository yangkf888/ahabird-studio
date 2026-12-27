// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import { buildSync } from "esbuild"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import assert from "node:assert/strict"

const root = fileURLToPath(new URL("../../", import.meta.url))
export const vendorPaths = [
  "argparse",
  "aws4fetch",
  "js-yaml",
  "jsonrepair",
  "fflate",
  "quickjs-emscripten-core",
  "@jitl/quickjs-ffi-types",
  "@jitl/quickjs-wasmfile-release-sync",
].map((name) => "server/node_modules/" + name)

function licenseTexts(packages) {
  const notices = []
  for (const path of [...packages].sort()) {
    const folder = join(root, path)
    const pkg = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"))
    const notice = readdirSync(folder).find((name) => /^(license|copying)(\.|$)/i.test(name))
    assert.ok(notice, "Missing license for " + pkg.name)
    notices.push(
      "## " +
        pkg.name +
        " " +
        pkg.version +
        " (" +
        pkg.license +
        ")\n\n" +
        readFileSync(join(folder, notice), "utf8"),
    )
  }

  return notices.join("\n\n")
}

// License exactly the SDK packages bundled with the offline protocol client.
export function buildProtocol() {
  const protocol = "server/src/local/agent-protocol.js"
  const { outputFiles, metafile } = buildSync({
    absWorkingDir: root,
    entryPoints: [protocol],
    platform: "node",
    target: "node22",
    format: "esm",
    write: false,
    metafile: true,
    bundle: true,
    legalComments: "inline",
    banner: {
      js: 'import { createRequire as localRequire } from "node:module"; const require = localRequire(import.meta.url);',
    },
  })
  assert.equal(outputFiles.length, 1)
  const protocolSource = outputFiles[0].text
  assert.ok(!protocolSource.includes(root) && !protocolSource.includes("/Users/"))
  const packages = new Set()
  for (const src of Object.keys(metafile.inputs)) {
    if (src === protocol) continue
    const path = src.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1]
    assert.ok(path?.startsWith("server/node_modules/") && !path.includes(".."), "Unexpected bundled package " + src)
    packages.add(path)
  }

  return { protocol, protocolSource, notice: "# Agent runtime licenses\n\n" + licenseTexts(packages) }
}

export function thirdPartyNotices(protocolNotice) {
  const entries = [
    ["Studio web", "web/dist/THIRD-PARTY.md"],
    ["Infinite Canvas · Model call interface reference", "docs/licenses/infinite-canvas-MIT.txt"],
    ["Director desk", "web/director-desk/LICENSE"],
    ["Director desk dependencies", "web/dist/director-desk/THIRD-PARTY.md"],
    ["Studio typeface", "web/public/fonts/ahabird-brand/OFL.txt"],
    ["Wordmark", "web/public/brand/ahabird-wordmark-OFL.txt"],
  ]
  return [
    ...entries.map(([title, source]) => "# " + title + "\n\n" + readFileSync(join(root, source), "utf8")),
    "# Local runtime dependencies\n\n" + licenseTexts(vendorPaths),
    protocolNotice,
  ].join("\n\n")
}
