// Parse nested prompt fields and shot timings without losing director instructions.
import { stripNarrativeShotExecutionConstraints } from "../../shared/narrative-shot-execution-prompt.js"
// This is not import/lineage validation.

function cleanHeading(text) {
    return text.replace(/^#+\s*/, "").trim();
}
function sectionBody(markdown, headingPatterns) {
    const lines = markdown.split(/\r?\n/);
    let start = -1;
    let startLevel = 0;
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const heading = /^(#{1,6})\s+(.+)$/.exec(line);
        if (!heading)
            continue;
        if (headingPatterns.some((pattern) => pattern.test(heading[2]))) {
            start = index + 1;
            startLevel = heading[1].length;
            break;
        }
    }
    if (start === -1)
        return "";
    const body = [];
    for (let index = start; index < lines.length; index += 1) {
        const heading = /^(#{1,6})\s+/.exec(lines[index]);
        if (heading && heading[1].length <= startLevel)
            break;
        body.push(lines[index]);
    }
    return body.join("\n").trim();
}
function firstUsefulLine(text) {
    return (text
        .split(/\r?\n/)
        .map((line) => line.replace(/^[-*]\s*/, "").trim())
        .find(Boolean) ?? "");
}
function parseList(text) {
    return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => /^[-*]\s+/.test(line) || /^\d+[.、]\s+/.test(line))
        .map((line) => line.replace(/^[-*]\s+/, "").replace(/^\d+[.、]\s+/, "").trim())
        .filter(Boolean);
}
function parseLabel(text, labels) {
    for (const label of labels) {
        const match = new RegExp(`${label}[：:]\\s*([^\\n]+)`).exec(text);
        if (match?.[1])
            return match[1].trim();
    }
    return undefined;
}
const multilineStopLabels = [
    "类型",
    "主体类型",
    "名称",
    "名字",
    "描述",
    "主体描述",
    "生成提示词",
    "提示词",
    "Prompt",
    "标签",
    "Tags",
    "关联场次",
    "相关场次",
    "证据",
    "来源",
    "依据",
    "场次",
    "对应场次",
    "时长",
    "运镜",
    "镜头",
    "Camera",
    "旁白/对白",
    "旁白",
    "对白",
    "声音",
    "绑定主体",
    "主体",
    "关联主体",
    "地点",
    "场景",
    "画面任务",
    "画面描述",
    "画幅",
    "出场主体",
    "负面约束",
    "负面提示词",
    "质量约束",
    "连续性提醒",
    "承接提醒",
    "图片提示词",
    "视频提示词",
];
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function fieldLinePattern(labels) {
    return new RegExp(`^\\s*(?:[-*]\\s*)?(?:${labels.map(escapeRegExp).join("|")})[：:]\\s*(.*)$`, "i");
}
function hasFieldLine(text, labels) {
    const pattern = fieldLinePattern(labels);
    return text.split(/\r?\n/).some((line) => pattern.test(line));
}
function parseMultilineLabel(text, labels) {
    const lines = text.split(/\r?\n/);
    const startPattern = fieldLinePattern(labels);
    const stopPattern = fieldLinePattern(multilineStopLabels);
    for (let index = 0; index < lines.length; index++) {
        const match = startPattern.exec(lines[index]);
        if (!match)
            continue;
        const indentation = lines[index].match(/^[\t ]*/)[0].replace(/\t/g, "    ").length;
        const parts = [match[1]?.trim() ?? ""];
        for (let nextIndex = index + 1; nextIndex < lines.length; nextIndex++) {
            const line = lines[nextIndex];
            if (/^\s*#{1,6}\s+/.test(line))
                break;
            if (/^\s*---+\s*$/.test(line))
                break;
            const nextIndentation = line.match(/^[\t ]*/)[0].replace(/\t/g, "    ").length;
            if (nextIndentation <= indentation && stopPattern.test(line))
                break;
            parts.push(line.trim());
        }
        const value = parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
        return value || undefined;
    }
    return parseLabel(text, labels);
}
function parseNames(value) {
    if (!value)
        return undefined;
    const names = value
        .split(/[、,，/]/)
        .map((item) => item.trim())
        .filter(Boolean);
    return names.length ? names : undefined;
}
// eslint-disable-next-line no-unused-vars -- Retained for a mechanically traceable source-parser migration.
function requiredLabel(text, labels, fallback) {
    return parseLabel(text, labels) ?? fallback;
}
function requiredMultilineLabel(text, labels, fallback) {
    return parseMultilineLabel(text, labels) ?? fallback;
}
function parseDurationSeconds(text) {
    const match = /(?:时长|duration)[：:\s]*(\d+(?:\.\d+)?)\s*秒?|(\d+(?:\.\d+)?)\s*秒/.exec(text);
    const raw = match?.[1] ?? match?.[2];
    if (!raw)
        return undefined;
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) ? value : undefined;
}
function parseTimeSlices(text) {
    if (!text)
        return undefined;
    const normalized = stripNarrativeShotExecutionConstraints(text).replace(/\r\n/g, "\n");
    const timecode = String.raw`\d+(?:\.\d+)?[\t ]*(?:s|秒)?[\t ]*[-–—至][\t ]*\d+(?:\.\d+)?[\t ]*(?:s|秒)?[\t ]*[：:]`;
    const boundary = normalized.includes("\n") ? "^[\\t ]*" : "(?:^|[；;])[\\t ]*";
    const matches = [...normalized.matchAll(new RegExp(`${boundary}(${timecode})`, "gmu"))]
        .map(match => ({ index: match.index + match[0].length - match[1].length }));
    // Semicolons belong to camera, performance and sound directions. Only the
    // next slice heading starts a slice; ranges inside sound/handoff fields do
    // not. A compact single-line timeline uses semicolons between its headings.
    const slices = matches.map((match, index) => normalized
        .slice(match.index, matches[index + 1]?.index ?? normalized.length)
        .trim().replace(/[；;]$/u, "").trim());
    return slices.length ? slices : undefined;
}
function parseNumberFromTitle(text) {
    const match = /(\d+)/.exec(text);
    if (!match)
        return undefined;
    const value = Number.parseInt(match[1], 10);
    return Number.isFinite(value) ? value : undefined;
}
function parseSceneSections(markdown) {
    const lines = markdown.split(/\r?\n/);
    const scenes = [];
    let current = null;
    for (const line of lines) {
        const heading = /^(#{2,4})\s*(场次\s*\d+|场景\s*\d+|镜头段落\s*\d+|Beat\s*\d+)[｜|:：\s]*(.*)$/i.exec(line);
        if (heading) {
            if (current)
                scenes.push({ title: current.title, body: current.body.join("\n").trim() });
            const suffix = heading[3]?.trim();
            current = { title: suffix ? `${heading[2].trim()}｜${suffix}` : heading[2].trim(), body: [] };
            continue;
        }
        if (current)
            current.body.push(line);
    }
    if (current)
        scenes.push({ title: current.title, body: current.body.join("\n").trim() });
    return scenes;
}
function parseSubjectSections(markdown) {
    const lines = markdown.split(/\r?\n/);
    const subjects = [];
    let current = null;
    for (const line of lines) {
        const heading = /^(#{2,4})\s*(主体\s*\d+)[｜|:：\s]*(.*)$/i.exec(line);
        if (heading) {
            if (current)
                subjects.push({ title: current.title, body: current.body.join("\n").trim() });
            const suffix = heading[2].trim() + (heading[3]?.trim() ? `｜${heading[3].trim()}` : "");
            current = { title: suffix, body: [] };
            continue;
        }
        if (current)
            current.body.push(line);
    }
    if (current)
        subjects.push({ title: current.title, body: current.body.join("\n").trim() });
    return subjects;
}
function parseShotSections(markdown) {
    const lines = markdown.split(/\r?\n/);
    const shots = [];
    let current = null;
    for (const line of lines) {
        const heading = /^(#{2,4})\s*(镜头\s*\d+)[｜|:：\s]*(.*)$/i.exec(line);
        if (heading) {
            if (current)
                shots.push({ title: current.title, body: current.body.join("\n").trim() });
            const suffix = heading[2].trim() + (heading[3]?.trim() ? `｜${heading[3].trim()}` : "");
            current = { title: suffix, body: [] };
            continue;
        }
        if (current)
            current.body.push(line);
    }
    if (current)
        shots.push({ title: current.title, body: current.body.join("\n").trim() });
    return shots;
}
function parseShotRelations(markdown) {
    const relationSection = sectionBody(markdown, [/分镜关系线索/, /镜头关系线索/]);
    const lines = parseList(relationSection);
    const relations = [];
    for (const line of lines) {
        if (/无明确/.test(line))
            continue;
        const shotPrefix = /^(?:镜头\s*)?(\d+)[｜|:：\s-]+(.+)$/.exec(line);
        const shotNumber = shotPrefix?.[1] ? Number.parseInt(shotPrefix[1], 10) : undefined;
        const body = (shotPrefix?.[2] ?? line).trim();
        const relationMatch = /^(.+?)\s*->\s*(.+?)\s*->\s*([^：:]+)(?:[：:]\s*(.+))?$/.exec(body);
        if (!relationMatch)
            continue;
        const evidence = relationMatch[4]
            ?.replace(/^证据[“"]?/, "")
            .replace(/[”"]$/, "")
            .trim();
        relations.push({
            shot_number: Number.isFinite(shotNumber) ? shotNumber : undefined,
            source: relationMatch[1].trim(),
            relation: relationMatch[2].trim(),
            target: relationMatch[3].trim(),
            evidence: evidence || undefined,
        });
    }
    return relations.length ? relations : undefined;
}
export function parseScriptDocument(markdown) {
    const title = markdown
        .split(/\r?\n/)
        .map((line) => (/^#\s+(.+)$/.exec(line)?.[1] ?? "").trim())
        .find(Boolean) || "未命名剧本";
    const summarySection = sectionBody(markdown, [/一句话摘要/, /章节摘要/, /故事摘要/]);
    const summary = firstUsefulLine(summarySection) || firstUsefulLine(markdown) || "摘要待补充";
    const anchorSection = sectionBody(markdown, [/可视化锚点/, /视觉锚点/, /视觉资产/]);
    const anchors = parseList(anchorSection).slice(0, 12);
    const scenes = parseSceneSections(markdown);
    const sceneOutline = scenes.map((scene) => ({
        scene_title: scene.title,
        dramatic_goal: parseLabel(scene.body, ["戏剧目标", "场次目标", "目标"]) ?? firstUsefulLine(scene.body) ?? "待确认",
        location_hint: parseLabel(scene.body, ["地点", "场景状态", "场景", "位置"]),
        character_focus: parseNames(parseLabel(scene.body, ["出场主体", "角色", "人物"])),
        prop_focus: parseNames(parseLabel(scene.body, ["场景/道具", "道具", "关键道具"])),
    }));
    const blocks = [];
    const paragraphs = [];
    const flushParagraphs = () => {
        if (!paragraphs.length)
            return;
        blocks.push({ type: "paragraph", text: paragraphs.join("\n").trim() });
        paragraphs.length = 0;
    };
    for (const line of markdown.split(/\r?\n/)) {
        const heading = /^(#{1,6})\s+(.+)$/.exec(line);
        if (heading) {
            flushParagraphs();
            blocks.push({ type: "heading", level: heading[1].length, text: cleanHeading(line) });
            continue;
        }
        if (!line.trim()) {
            flushParagraphs();
            continue;
        }
        paragraphs.push(line);
    }
    flushParagraphs();
    for (const scene of scenes) {
        blocks.push({
            type: "scene",
            title: scene.title,
            body: scene.body,
            dramatic_goal: parseLabel(scene.body, ["戏剧目标", "场次目标", "目标"]),
        });
    }
    return {
        legacy: {
            title_zh: title,
            summary_zh: summary,
            script_markdown: markdown,
            visual_anchors_zh: anchors,
            scene_outline_zh: sceneOutline,
        },
        blocks,
    };
}
export function validateScriptDocument(markdown) {
    const issues = [];
    if (!/^#\s+.+/m.test(markdown))
        issues.push("缺少一级标题");
    if (!/一句话摘要|章节摘要|故事摘要/.test(markdown))
        issues.push("缺少摘要区块");
    if (!/场次\s*\d+|场景\s*\d+|Beat\s*\d+/i.test(markdown))
        issues.push("缺少场次区块");
    if (!/剧本正文|画面推进|生产剧本|制作稿/.test(markdown))
        issues.push("缺少剧本正文或画面推进");
    for (const scene of parseSceneSections(markdown)) {
        if (!hasLabeledField(scene.body, ["戏剧目标", "场次目标", "目标"])) {
            issues.push(`${scene.title} 缺少戏剧目标`);
        }
        if (!hasFieldLine(scene.body, ["画面推进"])) {
            issues.push(`${scene.title} 缺少画面推进`);
        }
    }
    return issues;
}
export function parseSubjectDocument(markdown) {
    const summarySection = sectionBody(markdown, [/生成说明/, /提炼说明/, /主体说明/]);
    const analysis = parseList(summarySection);
    const subjectSections = parseSubjectSections(markdown);
    const subjectCards = subjectSections.map((subject, index) => {
        const titleParts = subject.title.split("｜").map((item) => item.trim()).filter(Boolean);
        const subjectType = parseLabel(subject.body, ["类型", "主体类型"]) ?? titleParts[1] ?? "主体";
        const name = parseLabel(subject.body, ["名称", "名字"]) ?? titleParts[2] ?? titleParts[1] ?? `主体 ${index + 1}`;
        const tags = parseNames(parseLabel(subject.body, ["标签", "Tags"]));
        const relatedScenes = parseNames(parseLabel(subject.body, ["关联场次", "相关场次"]));
        return {
            subject_type: subjectType,
            name_zh: name,
            description_zh: requiredMultilineLabel(subject.body, ["描述", "主体描述"], "描述待补充"),
            prompt_zh: requiredMultilineLabel(subject.body, ["生成提示词", "提示词", "Prompt"], "提示词待补充"),
            tags_zh: tags,
            source_evidence_zh: parseLabel(subject.body, ["证据", "来源", "依据"]),
            related_scene_titles_zh: relatedScenes,
        };
    });
    const blocks = subjectSections.map((subject) => ({
        type: "subject",
        title: subject.title,
        body: subject.body,
        subject_type: parseLabel(subject.body, ["类型", "主体类型"]),
        name_zh: parseLabel(subject.body, ["名称", "名字"]),
    }));
    return {
        legacy: {
            analysis_summary_zh: analysis.length ? analysis : ["主体卡已按剧本确认稿提炼。"],
            subject_cards_zh: subjectCards,
        },
        blocks,
    };
}
function hasLabeledField(markdown, labels) {
    const labelPattern = labels.map(escapeRegExp).join("|");
    return new RegExp(`^\\s*(?:[-*]\\s*)?(?:${labelPattern})\\s*[：:]\\s*\\S+`, "im").test(markdown);
}
function hasUsefulLabeledField(markdown, labels) {
    const value = parseMultilineLabel(markdown, labels);
    if (!value)
        return false;
    return !/^(?:待补充|暂无|无|提示词待补充|描述待补充)$/i.test(value.trim());
}
export function validateSubjectDocument(markdown, options = {}) {
    const issues = [];
    const subjectSections = parseSubjectSections(markdown);
    const emptySubjectResult = options.allowEmptySubjectCards === true &&
        /无新增主体|没有新增主体|未发现.*新主体|无需补充主体|无需新增主体|无缺失主体/.test(markdown);
    if (!/^#\s+.+/m.test(markdown))
        issues.push("缺少一级标题");
    if (!/主体卡/.test(markdown))
        issues.push("缺少主体卡区块");
    if (!emptySubjectResult && subjectSections.length === 0)
        issues.push("缺少主体条目");
    if (!emptySubjectResult && !hasUsefulLabeledField(markdown, ["生成提示词", "提示词", "Prompt"])) {
        issues.push("缺少主体生成提示词");
    }
    for (const subject of subjectSections) {
        if (!hasLabeledField(subject.body, ["类型", "主体类型"]))
            issues.push(`${subject.title} 缺少类型`);
        if (!hasLabeledField(subject.body, ["名称", "名字"]))
            issues.push(`${subject.title} 缺少名称`);
        if (!hasUsefulLabeledField(subject.body, ["描述", "主体描述"]))
            issues.push(`${subject.title} 缺少描述`);
        if (!hasUsefulLabeledField(subject.body, ["生成提示词", "提示词", "Prompt"])) {
            issues.push(`${subject.title} 缺少生成提示词`);
        }
    }
    return issues;
}
export function parseShotDocument(markdown) {
    const summarySection = sectionBody(markdown, [/生产说明/, /分镜说明/, /生成说明/]);
    const analysis = parseList(summarySection);
    const shotSections = parseShotSections(markdown);
    const shotRelations = parseShotRelations(markdown);
    const shotCards = shotSections.map((shot, index) => {
        const titleParts = shot.title.split("｜").map((item) => item.trim()).filter(Boolean);
        const shotNumber = parseNumberFromTitle(titleParts[0] ?? shot.title) ?? index + 1;
        const duration = parseDurationSeconds(shot.body) ?? 5;
        const narration = parseLabel(shot.body, ["旁白/对白", "旁白", "对白", "声音"]);
        const prompt = requiredMultilineLabel(shot.body, ["生成提示词", "提示词", "Prompt"], "提示词待补充");
        return {
            shot_number: shotNumber,
            title_zh: titleParts.slice(1).join("｜") || `镜头 ${String(shotNumber).padStart(2, "0")}`,
            duration_seconds: duration,
            aspect_ratio: parseLabel(shot.body, ["画幅", "比例", "目标画幅"]),
            camera_zh: parseNames(parseLabel(shot.body, ["运镜", "镜头", "Camera"])) ?? ["中景"],
            narration_zh: narration && narration !== "无" ? narration : undefined,
            visual_task_zh: parseMultilineLabel(shot.body, ["画面描述", "画面任务", "画面内容"]),
            prompt_zh: prompt,
            linked_subjects_zh: parseNames(parseLabel(shot.body, ["绑定主体", "主体", "关联主体"])) ?? [],
            time_slices_zh: parseTimeSlices(prompt),
            scene_title_zh: parseLabel(shot.body, ["场次", "对应场次"]),
            scene_location_zh: parseLabel(shot.body, ["地点", "场景"]),
            negative_prompt_zh: parseMultilineLabel(shot.body, ["负面约束", "负面提示词", "质量约束"]),
            continuity_note_zh: parseMultilineLabel(shot.body, ["连续性提醒", "连续性", "承接提醒", "分镜承接"]),
        };
    });
    const blocks = shotSections.map((shot, index) => ({
        type: "shot",
        title: shot.title,
        body: shot.body,
        shot_number: parseNumberFromTitle(shot.title) ?? index + 1,
        duration_seconds: parseDurationSeconds(shot.body),
    }));
    return {
        legacy: {
            analysis_summary_zh: analysis.length ? analysis : ["分镜提示词已按剧本和主体卡生成。"],
            shot_relations_zh: shotRelations,
            shot_cards_zh: shotCards,
            total_duration_seconds: shotCards.reduce((sum, shot) => sum + shot.duration_seconds, 0),
        },
        blocks,
    };
}
export function validateShotDocument(markdown) {
    const issues = [];
    if (!/^#\s+.+/m.test(markdown))
        issues.push("缺少一级标题");
    if (!/分镜关系线索/.test(markdown))
        issues.push("缺少分镜关系线索区块");
    if (!/分镜卡|镜头\s*\d+/.test(markdown))
        issues.push("缺少分镜卡区块");
    if (!/镜头\s*\d+/i.test(markdown))
        issues.push("缺少镜头条目");
    if (!hasUsefulLabeledField(markdown, ["生成提示词", "提示词", "Prompt"]))
        issues.push("缺少镜头生成提示词");
    for (const shot of parseShotSections(markdown)) {
        if (!hasLabeledField(shot.body, ["画幅", "比例", "目标画幅"]))
            issues.push(`${shot.title} 缺少画幅`);
        if (!hasLabeledField(shot.body, ["场次", "对应场次"]))
            issues.push(`${shot.title} 缺少场次`);
        if (!hasLabeledField(shot.body, ["时长", "duration"]))
            issues.push(`${shot.title} 缺少时长`);
        if (!hasLabeledField(shot.body, ["运镜", "镜头", "Camera"]))
            issues.push(`${shot.title} 缺少运镜`);
        if (!hasLabeledField(shot.body, ["出场主体"]))
            issues.push(`${shot.title} 缺少出场主体`);
        if (!hasLabeledField(shot.body, ["绑定主体", "主体", "关联主体"]))
            issues.push(`${shot.title} 缺少绑定主体`);
        if (!hasUsefulLabeledField(shot.body, ["画面描述", "画面任务", "画面内容"])) {
            issues.push(`${shot.title} 缺少画面描述`);
        }
        if (!hasUsefulLabeledField(shot.body, ["生成提示词", "提示词", "Prompt"])) {
            issues.push(`${shot.title} 缺少生成提示词`);
        }
        if (!hasUsefulLabeledField(shot.body, ["负面约束", "负面提示词", "质量约束"])) {
            issues.push(`${shot.title} 缺少负面约束`);
        }
        if (!hasUsefulLabeledField(shot.body, ["连续性提醒", "连续性", "承接提醒", "分镜承接"])) {
            issues.push(`${shot.title} 缺少连续性提醒`);
        }
    }
    return issues;
}
