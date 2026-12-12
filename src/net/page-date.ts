// When a page says it was published. The date is read from the page's own markup: structured data (JSON-LD)
// first, then meta tags, then a <time> element. It is the page's word about itself and nothing more: a site can
// state a wrong date, and a page can be edited after the date it shows. See the notes on point-in-time searches
// in web-source.ts.

/** A moment a page states. `day` is true when the page gave a calendar day and no time of day. */
export type Stamp = { /** ISO date-time in UTC. For a day, the start of that day. */ at: string; day: boolean };

export type PageDates = {
  published?: Stamp;
  modified?: Stamp;
  /** Where the publication date was read. */
  from?: "json-ld" | "meta" | "time";
  /** The schema.org types the page's structured data declares, lower case. */
  types: string[];
};

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

const DAY_MS = 86_400_000;
/** A page written late on the 12th in the furthest-ahead time zone is, in UTC, still dated up to 14 hours ahead. */
const ZONE_SLACK_MS = 14 * 3_600_000, CLOCK_SLACK_MS = 10 * 60_000;
/** Nothing on the web was published before this; earlier dates are the empty values of a publishing system. */
const FIRST_YEAR = 1990;

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,]\d{1,9})?)?\s?(Z|[+-]\d{2}(?::?\d{2})?)?)?$/i;
const SLASHED = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/;
const PACKED = /^(\d{4})(\d{2})(\d{2})$/;
/** "Tue, 03 Jun 2026 10:00:00 GMT" and "3 June 2026". */
const DAY_FIRST = /^(?:[a-z]{3,9},?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?\s+(\d{4})(?:,?\s+(\d{2}):(\d{2})(?::(\d{2}))?\s*(GMT|UTC|UT|Z|[+-]\d{2}:?\d{2})?)?$/i;
/** "June 3, 2026". */
const MONTH_FIRST = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i;

type Parts = { y: number; mo: number; d: number; h?: number; mi?: number; s?: number; zone?: string };

function parts(text: string): Parts | null {
  let m = ISO.exec(text);
  if (m) return { y: +m[1], mo: +m[2], d: +m[3], ...(m[4] !== undefined ? { h: +m[4], mi: +m[5], s: +(m[6] ?? 0) } : {}), ...(m[7] ? { zone: m[7] } : {}) };
  m = SLASHED.exec(text) ?? PACKED.exec(text);
  if (m) return { y: +m[1], mo: +m[2], d: +m[3] };
  m = DAY_FIRST.exec(text);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    return mo === undefined ? null : { y: +m[3], mo, d: +m[1], ...(m[4] !== undefined ? { h: +m[4], mi: +m[5], s: +(m[6] ?? 0) } : {}), ...(m[7] ? { zone: m[7] } : {}) };
  }
  m = MONTH_FIRST.exec(text);
  if (m) {
    const mo = MONTHS[m[1].toLowerCase()];
    return mo === undefined ? null : { y: +m[3], mo, d: +m[2] };
  }
  return null;
}

/** Minutes east of UTC, or null when the text is not a zone this reads. */
function offsetMinutes(zone: string): number | null {
  if (/^(?:z|gmt|utc|ut)$/i.test(zone)) return 0;
  const m = /^([+-])(\d{2}):?(\d{2})?$/.exec(zone);
  if (!m) return null;
  const hours = +m[2], minutes = +(m[3] ?? 0);
  if (hours > 14 || minutes > 59) return null;
  return (m[1] === "-" ? -1 : 1) * (hours * 60 + minutes);
}

/**
 * A date as a page or a search service wrote it, as one moment in UTC; undefined when it is not a date this
 * reads, cannot exist (30 February, month 13, the year 1), or lies in the future by the clock given. A time
 * with no zone is read as UTC. Only forms that mean one thing are read: "03/04/2026" is not.
 */
export function readStamp(raw: unknown, now: number): Stamp | undefined {
  if (typeof raw !== "string") return undefined;
  const text = raw.trim().replace(/\s+/g, " ");
  if (text.length < 8 || text.length > 40) return undefined;
  const p = parts(text);
  if (!p) return undefined;
  if (p.y < FIRST_YEAR || p.y > 9999 || p.mo < 1 || p.mo > 12 || p.d < 1) return undefined;
  const day = p.h === undefined;
  const h = p.h ?? 0, mi = p.mi ?? 0, s = Math.min(p.s ?? 0, 59);
  if (h > 23 || mi > 59 || (p.s ?? 0) > 60) return undefined;
  const local = Date.UTC(p.y, p.mo - 1, p.d, h, mi, s);
  const back = new Date(local);
  // A day the calendar does not have rolls over into the next month; that is how it is caught.
  if (back.getUTCFullYear() !== p.y || back.getUTCMonth() !== p.mo - 1 || back.getUTCDate() !== p.d) return undefined;
  const offset = p.zone === undefined ? 0 : offsetMinutes(p.zone);
  if (offset === null) return undefined;
  const at = local - offset * 60_000;
  if (at > now + (p.zone === undefined ? ZONE_SLACK_MS : CLOCK_SLACK_MS)) return undefined;
  return { at: new Date(at).toISOString(), day };
}

/** The latest moment a stamp can stand for: a day runs to its last millisecond. */
export function latest(stamp: Stamp): number {
  return Date.parse(stamp.at) + (stamp.day ? DAY_MS - 1 : 0);
}

// ---- Reading the markup ----------------------------------------------------------------------------------------

const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(ATTR)) {
    const name = m[1].toLowerCase();
    if (!(name in out)) out[name] = (m[2] ?? m[3] ?? m[4] ?? "").trim();
  }
  return out;
}

/** Control characters, which a publishing system sometimes leaves inside a JSON string. Built from code points. */
const CONTROL = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(31)}]+`, "g");

function parseJson(body: string): unknown {
  const text = body.replace(/^\s*(?:<!--|\/\/\s*<!\[CDATA\[|<!\[CDATA\[)/, "").replace(/(?:-->|\/\/\s*\]\]>|\]\]>)\s*$/, "").trim();
  if (text === "" || text.length > 400_000) return undefined;
  try { return JSON.parse(text) as unknown; } catch { /* try once more below */ }
  try { return JSON.parse(text.replace(CONTROL, " ")) as unknown; } catch { return undefined; }
}

type Node = Record<string, unknown>;

/** Every object in a JSON-LD value, outermost first, with limits so a hostile page cannot make this slow. */
function nodesOf(value: unknown, out: Node[], depth: number): void {
  if (out.length >= 400 || depth > 8 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) { for (const v of value.slice(0, 100)) nodesOf(v, out, depth + 1); return; }
  const node = value as Node;
  out.push(node);
  for (const v of Object.values(node)) if (v !== null && typeof v === "object") nodesOf(v, out, depth + 1);
}

function typesOf(node: Node): string[] {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase().replace(/^https?:\/\/schema\.org\//, ""));
}

/** Types whose dates are about a comment, a review or a person on the page, not about the page. */
const NOT_THE_PAGE = /comment|answer|review|rating|person|organization/;
const ARTICLE = /article|posting|report/;

const PUBLISHED_META = ["article:published_time", "og:published_time", "date", "dc.date", "dc.date.issued", "datepublished", "pubdate", "sailthru.date"];
const MODIFIED_META = ["article:modified_time", "og:updated_time", "datemodified", "dc.date.modified", "last-modified"];

/**
 * The dates a page states about itself, and the schema.org types it declares. `now` is the clock a date is
 * checked against: a date later than now is not believed.
 *
 * Order for the publication date: JSON-LD `datePublished`, then JSON-LD `dateModified`, then the meta tags in
 * the order of PUBLISHED_META, then a <time datetime> element (one marked as the publication time first).
 * A value that is not a possible date is passed over and the next place is tried.
 */
export function pageDates(html: string, now: number): PageDates {
  // Comments are not markup: a tag inside one states nothing.
  const src = (html.length > 1_500_000 ? html.slice(0, 1_500_000) : html).replace(/<!--[\s\S]*?(?:-->|$)/g, "");
  const out: PageDates = { types: [] };

  const nodes: Node[] = [];
  let blocks = 0;
  for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/^application\/ld\+json\b/i.test(attributes(m[1]).type ?? "")) continue;
    if (++blocks > 20) break;
    nodesOf(parseJson(m[2]), nodes, 0);
  }
  const types = new Set<string>();
  for (const n of nodes) for (const t of typesOf(n)) types.add(t);
  out.types = [...types].slice(0, 40);

  // The page's own node first (an article, a posting, a report), then any other that is not a comment or a review.
  const dated = nodes.filter((n) => !typesOf(n).some((t) => NOT_THE_PAGE.test(t)));
  const ranked = [...dated.filter((n) => typesOf(n).some((t) => ARTICLE.test(t))), ...dated.filter((n) => !typesOf(n).some((t) => ARTICLE.test(t)))];
  const fromNodes = (key: string): Stamp | undefined => {
    for (const n of ranked) { const s = readStamp(n[key], now); if (s) return s; }
    return undefined;
  };
  const ldPublished = fromNodes("datePublished"), ldModified = fromNodes("dateModified");

  // What is inside a script or a style is not markup either.
  const markup = src.replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "");
  const meta = new Map<string, string>();
  for (const m of markup.matchAll(/<meta\b([^>]*)>/gi)) {
    const a = attributes(m[1]);
    const name = (a.property || a.name || a.itemprop || a["http-equiv"] || "").toLowerCase();
    if (name && a.content && !meta.has(name)) meta.set(name, a.content);
  }
  const fromMeta = (names: string[]): Stamp | undefined => {
    for (const name of names) { const s = readStamp(meta.get(name), now); if (s) return s; }
    return undefined;
  };
  const metaPublished = fromMeta(PUBLISHED_META), metaModified = fromMeta(MODIFIED_META);

  let marked: Stamp | undefined, first: Stamp | undefined;
  for (const m of markup.matchAll(/<time\b([^>]*)>/gi)) {
    const a = attributes(m[1]);
    const s = readStamp(a.datetime, now);
    if (!s) continue;
    first ??= s;
    if ("pubdate" in a || /datepublished/i.test(a.itemprop ?? "") || /publish|posted|entry-date|post-date|dateline/i.test(a.class ?? "")) { marked = s; break; }
  }
  const timed = marked ?? first;

  const modified = ldModified ?? metaModified;
  if (modified) out.modified = modified;
  if (ldPublished) { out.published = ldPublished; out.from = "json-ld"; }
  else if (ldModified) { out.published = ldModified; out.from = "json-ld"; }
  else if (metaPublished) { out.published = metaPublished; out.from = "meta"; }
  else if (timed) { out.published = timed; out.from = "time"; }
  return out;
}
