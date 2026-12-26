import { createElement, type ReactNode } from "react";

export type DocumentMarkdownBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[]; ordered: boolean; start: number }
  | { kind: "rule" }
  | { kind: "table"; headings: string[]; rows: string[][]; align: ("left" | "right" | "center" | undefined)[] };

// Render text and allowlisted React elements only; source HTML stays literal.
function safeLink(value: string): string | null {
  if (/\s|\\/u.test(value) || [...value].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return null;
  if (/^https?:\/\//iu.test(value) || /^mailto:[^@]+@[^@]+$/iu.test(value)) return value;
  if (/^(?:\/(?!\/)|#)/u.test(value)) return value;
  return null;
}

function inline(text: string, links: boolean): ReactNode[] {
  const pattern = links ? /(\*\*[^*\r\n]+\*\*|\[[^\]\r\n]+\]\([^\s)]+\))/gu : /(\*\*[^*\r\n]+\*\*)/gu;
  return text.split(pattern).map((part, index) => {
    if (/^\*\*[^*\r\n]+\*\*$/u.test(part)) return <strong key={index}>{part.slice(2, -2)}</strong>;
    const link = links ? /^\[([^\]\r\n]+)\]\(([^\s)]+)\)$/u.exec(part) : null;
    const href = link ? safeLink(link[2]) : null;
    if (link && href) return <a key={index} href={href} rel="noopener noreferrer">{inline(link[1], false)}</a>;
    return part;
  });
}

function tableCells(line: string): string[] {
  const source = line.trim(), cells: string[] = [];
  let cell = "";
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\\" && source[index + 1] === "|") { cell += "|"; index += 1; }
    else if (source[index] === "|") { cells.push(cell.trim()); cell = ""; }
    else cell += source[index];
  }
  cells.push(cell.trim());
  if (source.startsWith("|") && cells[0] === "") cells.shift();
  if (source.endsWith("|") && cells.at(-1) === "") cells.pop();
  return cells;
}

// Shared with the narrative reader to preserve paragraph, list and table behavior.
export function parseDocumentMarkdown(text: string, omitLeadingTitle = false, documentTitle?: string): DocumentMarkdownBlock[] {
  const blocks: DocumentMarkdownBlock[] = [], paragraph: string[] = [];
  let list: string[] = [], ordered = false, start = 1;
  const flushParagraph = () => { if (paragraph.length) blocks.push({ kind: "paragraph", text: paragraph.join("\n") }); paragraph.length = 0; };
  const flushList = () => { if (list.length) blocks.push({ kind: "list", items: list, ordered, start }); list = []; };
  const lines = text.split(/\r?\n/u);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) { flushParagraph(); flushList(); continue; }
    const headings = line.includes("|") ? tableCells(line) : [];
    const separator = headings.length > 0 && lines[index + 1] !== undefined ? tableCells(lines[index + 1]) : [];
    if (headings.length > 0 && separator.length === headings.length && separator.every(cell => /^:?-{3,}:?$/u.test(cell))) {
      flushParagraph(); flushList();
      const rows: string[][] = [];
      let next = index + 2;
      while (next < lines.length && lines[next].trim() && lines[next].includes("|")) {
        const cells = tableCells(lines[next]);
        rows.push(headings.map((_, column) => column === headings.length - 1 ? cells.slice(column).join(" | ") : cells[column] ?? ""));
        next += 1;
      }
      blocks.push({ kind: "table", headings, rows, align: separator.map(cell => cell.startsWith(":") && cell.endsWith(":")
        ? "center" : cell.endsWith(":") ? "right" : cell.startsWith(":") ? "left" : undefined) });
      index = next - 1; continue;
    }
    if (/^(?:-{3,}|\*{3,}|_{3,})$/u.test(line.replace(/\s/gu, ""))) { flushParagraph(); flushList(); blocks.push({ kind: "rule" }); continue; }
    const heading = /^(#{1,4})\s+(.+)$/u.exec(line);
    if (heading) { flushParagraph(); flushList(); blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] }); continue; }
    const bullet = /^(?:[-*•]|(\d{1,9})[.)])\s+(.+)$/u.exec(line);
    if (bullet) {
      flushParagraph();
      const nextOrdered = bullet[1] !== undefined;
      if (list.length && ordered !== nextOrdered) flushList();
      if (!list.length) { ordered = nextOrdered; start = nextOrdered ? Number(bullet[1]) : 1; }
      list.push(bullet[2]); continue;
    }
    flushList(); paragraph.push(line);
  }
  flushParagraph(); flushList();
  const normalizeTitle = (value: string) => value.replace(/\*\*/gu, "").replace(/^《|》$/gu, "").trim();
  return omitLeadingTitle && blocks[0]?.kind === "heading" && blocks[0].level === 1 &&
    (documentTitle === undefined || normalizeTitle(blocks[0].text) === normalizeTitle(documentTitle)) ? blocks.slice(1) : blocks;
}

export function DocumentMarkdown({ text, blocks, className = "document-markdown", headingOffset = 0,
  links = true, idPrefix, tableClassName = "document-markdown__table", omitLeadingTitle = false, documentTitle }: {
  text?: string; blocks?: DocumentMarkdownBlock[]; className?: string; headingOffset?: number; links?: boolean;
  idPrefix?: string; tableClassName?: string; omitLeadingTitle?: boolean; documentTitle?: string;
}) {
  return <div className={className}>{(blocks ?? parseDocumentMarkdown(text ?? "", omitLeadingTitle, documentTitle)).map((block, index) => {
    if (block.kind === "heading") return createElement(`h${Math.max(2, Math.min(block.level + headingOffset, 5))}`,
      { key: index, id: idPrefix ? `${idPrefix}-${index}` : undefined }, inline(block.text, links));
    if (block.kind === "rule") return <hr key={index} />;
    if (block.kind === "table") return <div key={index} className={tableClassName} role="region" aria-label="文稿表格" tabIndex={0}>
      <table><thead><tr>{block.headings.map((heading, column) => <th key={column} scope="col" style={{ textAlign: block.align[column] }}>{inline(heading, links)}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, column) => <td key={column} style={{ textAlign: block.align[column] }}>{inline(cell, links)}</td>)}</tr>)}</tbody>
      </table>
    </div>;
    if (block.kind === "list") return createElement(block.ordered ? "ol" : "ul", { key: index, ...(block.ordered ? { start: block.start } : {}) },
      block.items.map((item, itemIndex) => <li key={itemIndex}>{inline(item, links)}</li>));
    return <p key={index}>{inline(block.text, links)}</p>;
  })}</div>;
}
