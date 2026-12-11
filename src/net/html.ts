// A web page as the text a person would read on it. Scripts, styles and markup go; so does text the page hides
// from a reader (a `hidden` attribute, display:none and the like, aria-hidden), because hidden text is where
// instructions meant for a model are put. What is left is still outside text: data, never an instruction.

import { plain } from "../research/text.ts";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** Elements whose content is never something a reader sees as text. */
const UNSEEN = new Set(["script", "style", "noscript", "template", "svg", "iframe", "object", "head", "select", "textarea", "canvas", "audio", "video"]);
/** Elements whose content is not markup: it runs to the matching close tag whatever is inside. */
const RAW = new Set(["script", "style", "textarea", "title"]);
const BLOCK = new Set(["p", "div", "section", "article", "main", "header", "footer", "aside", "nav", "li", "ul", "ol", "tr", "table", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "br", "hr", "dd", "dt", "figcaption", "form"]);

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", yen: "¥", copy: "©", reg: "®", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", times: "×", middot: "·", bull: "•", deg: "°", percnt: "%" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,10});/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : " ";
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

function hides(attrs: string): boolean {
  if (/(?:^|\s)hidden(?:\s|=|$)/i.test(attrs)) return true;
  if (/aria-hidden\s*=\s*["']?true/i.test(attrs)) return true;
  const style = /style\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const css = (style?.[1] ?? style?.[2] ?? "").replace(/\s+/g, "").toLowerCase();
  return /display:none|visibility:hidden|font-size:0(?![.\d])|opacity:0(?![.\d])|(?:width|height):0(?![.\d])/.test(css);
}

export type PageText = { title: string; text: string; /** How many hidden elements were left out. */ hidden: number };

export function htmlToText(html: string, maxChars = 200_000): PageText {
  const src = html.length > 4_000_000 ? html.slice(0, 4_000_000) : html;
  const out: string[] = [];
  const stack: { name: string; unseen: boolean }[] = [];
  let title = "", hidden = 0, unseen = 0, size = 0, cells = 0;
  const tag = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>|<\?[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let at = 0;
  const text = (to: number): void => {
    if (to > at && unseen === 0 && size < maxChars) { const t = decodeEntities(src.slice(at, to)); out.push(t); size += t.length; }
  };
  for (let m = tag.exec(src); m !== null; m = tag.exec(src)) {
    text(m.index);
    at = tag.lastIndex;
    if (m[2] === undefined) continue; // a comment, a doctype or a processing instruction
    const name = m[2].toLowerCase(), closing = m[1] === "/", attrs = m[3] ?? "";
    if (closing) {
      const i = stack.map((e) => e.name).lastIndexOf(name);
      if (i >= 0) for (const gone of stack.splice(i)) if (gone.unseen) unseen--;
      if (BLOCK.has(name)) out.push("\n");
      continue;
    }
    if (BLOCK.has(name)) out.push("\n");
    // Cells of one row are set apart, or "RTX 4090" and "$0.36" would read as one word.
    if (name === "tr") cells = 0;
    else if (name === "td" || name === "th") { if (cells++ > 0 && unseen === 0) out.push(" | "); }
    if (RAW.has(name)) {
      const close = new RegExp(`</${name}\\s*>`, "i").exec(src.slice(at));
      const body = close ? src.slice(at, at + close.index) : src.slice(at);
      if (name === "title" && !title) title = plain(decodeEntities(body)).slice(0, 300);
      at = close ? at + close.index + close[0].length : src.length;
      tag.lastIndex = at;
      continue;
    }
    if (VOID.has(name) || /\/\s*$/.test(attrs)) continue;
    const hide = UNSEEN.has(name) || hides(attrs);
    if (hide && !UNSEEN.has(name)) hidden++;
    if (hide) unseen++;
    stack.push({ name, unseen: hide });
  }
  text(src.length);
  const lines = out.join("").split(/\n+/).map((l) => plain(l)).filter(Boolean);
  return { title, text: lines.join("\n").slice(0, maxChars), hidden };
}

/**
 * Plain text as paragraphs. Text files are often wrapped at a fixed width, and a line break in the middle of a
 * sentence would cut it in two for every reader after this. A line that runs close to the width of the longest
 * lines is taken as wrapped and joined to the next; a short line, a blank line or a list mark ends the paragraph.
 */
export function unwrapPlain(raw: string, maxChars = 200_000): string {
  const lines = raw.slice(0, 4_000_000).split(/\r\n|\r|\n/).map((l) => plain(l));
  const lengths = lines.map((l) => l.length).filter((n) => n > 0).sort((a, b) => a - b);
  // The width the text was wrapped at: near the longest lines. Text that was never wrapped has no such width.
  const width = lengths.length ? lengths[Math.floor(lengths.length * 0.9)] : 0;
  const wrapped = width >= 40 && width <= 140;
  const out: string[] = [];
  let open = false;
  for (const line of lines) {
    if (!line) { open = false; continue; }
    const mark = /^(?:[-*•–]\s|\d{1,3}[.)]\s|#{1,6}\s|\|)/.test(line);
    if (open && !mark) out[out.length - 1] += " " + line; else out.push(line);
    open = wrapped && line.length >= width * 0.7;
  }
  return out.join("\n").slice(0, maxChars);
}
