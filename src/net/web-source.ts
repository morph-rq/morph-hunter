// A live web source for the research step. It asks a search service the person set up for addresses, reads
// those pages as the program it is, and hands them on as documents.
//
// What it does and does not do:
//  - It reads only the pages a search returned. It never follows a link inside a page.
//  - It obeys each site's robots.txt, keeps a pause between two requests to one site, and makes only a few
//    requests at once. It says who it is in its User-Agent and never pretends to be a browser.
//  - It keeps pages, robots files and search results in a cache, so that the same thing is not asked twice.
//  - Everything it returns is outside text: data to weigh, never an instruction. It adds no facts and no
//    signals of its own. A page's standing is low unless its address or the person says more (see kindOf).
//
// Point in time. With `asOf`, a document is returned only when it has a publication date that is not later.
// A page with no date is left out and counted. Two limits remain and cannot be closed from here:
//  - the date is the page's own word, and a site can state a wrong one;
//  - the text is what the page says when it was fetched, and a page can be edited after the date it shows.
//    A page that itself says it was changed after `asOf` is left out, but a page need not say so.
// The search service also ranks by what it knows today. A search as of a past date is therefore a filter over
// today's web, not the web as it stood then.

import fs from "node:fs";
import net from "node:net";
import { addressKind, assertFetchable, FetchRefused, safeFetch, type Fetched } from "./safe-fetch.ts";
import { htmlToText, unwrapPlain } from "./html.ts";
import { isLocalHost } from "../model/config.ts";
import { contentId } from "../core/util.ts";
import type { Doc, SearchSource } from "../research/types.ts";
import type { SourceKind } from "../world/types.ts";
import { Backends, brave, reason, retryAfterMs, searxng, type Hit, type SearchBackend } from "./search-backends.ts";
import { HostBusy, HostGate, limiter, realClock, type Clock } from "./polite.ts";
import { WebCache } from "./web-cache.ts";
import { robotsAllows, robotsPolicy, type RobotsPolicy } from "./robots.ts";
import { latest, pageDates, readStamp, type PageDates, type Stamp } from "./page-date.ts";
import { canonicalAddress, hostPort, kindOf, originOf } from "./web-address.ts";

export type WebSourceOptions = {
  /** A SearXNG instance to ask, such as "http://127.0.0.1:8888". Asked first when both services are set. */
  searxng?: { baseUrl: string };
  /** The Brave Search API with the person's own key. `baseUrl` is for tests only. */
  brave?: { key: string; baseUrl?: string };
  /** Search services to ask in place of the two above, in this order. For tests, and for services added later. */
  backends?: SearchBackend[];
  /** The folder the cache is kept in. Without one, pages are remembered only while the program runs. */
  cacheDir?: string;
  /** A way to reach the person, added to the User-Agent. Only ever what the person set; never made up. */
  contact?: string;
  /** Hosts the person vouches for and the standing their pages get: { "ons.gov.uk": "official" }. */
  kinds?: Record<string, SourceKind>;
  /** Documents returned when a search does not say how many. Default 6; never more than 10. */
  limit?: number;
  /** How long a fetched page is used before it is fetched again. Default 24 hours. */
  pageFreshMs?: number;
  /** How long the results for one query are reused. Default one hour. */
  searchFreshMs?: number;
  /** The least time between two requests to one site. Default one second; a site's Crawl-delay raises it. */
  minGapMs?: number;
  /** The longest pause a site's Crawl-delay can ask for. Default 30 seconds. */
  maxCrawlDelayMs?: number;
  /** The longest one search waits for a site's pause. A page that would need longer is left for a later search. Default 10 seconds. */
  maxWaitMs?: number;
  /** Requests in the air at once, over all sites. Default 3. */
  concurrency?: number;
  /** Give up on a page that sends nothing for this long. The whole page may take twice as long. Default 12 seconds. */
  pageTimeoutMs?: number;
  /** Stop reading a page after this many bytes. Default 1,500,000. */
  maxPageBytes?: number;
  /** The most text kept from one page. Default 40,000 characters. */
  maxTextChars?: number;
  /** A page with less text than this is not worth a document. Default 200 characters. */
  minTextChars?: number;
  /** Files kept in the cache folder before the oldest are removed. Default 2000. */
  maxCacheEntries?: number;
  /** The clock and the waiting, for tests. */
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  /** For tests only: sites on this machine that pages may be read from, as "host:port". Never set from settings. */
  allowHosts?: string[];
  /** The version named in the User-Agent. Default: the one in package.json. */
  version?: string;
};

export type LeftOut = { url: string; /** A few plain words. */ why: string };

/** What one search did, for a person to read. */
export type SearchNote = {
  query: string;
  asOf?: string;
  /** The search service that answered, or null when none did. */
  backend: string | null;
  /** Addresses the service returned. */
  hits: number;
  /** Documents handed on. */
  documents: number;
  /** Pages read for this search: over the network, and from the cache. */
  fetched: number;
  fromCache: number;
  /** With `asOf`: pages left out for having no date, a later date, or a later change. */
  undated: number;
  later: number;
  editedLater: number;
  leftOut: LeftOut[];
  /** The same in a sentence or two. */
  summary: string;
};

export type WebProblem = { /** A search service's name, or "cache". */ part: string; /** A plain sentence. */ problem: string; at?: string; restingUntil?: string };

export type WebTotals = { searches: number; documents: number; pagesFetched: number; pagesFromCache: number; robotsFetched: number; undated: number; later: number; editedLater: number; leftOut: number };

export interface WebSource extends SearchSource {
  /** What is wrong now: search services that are failing or resting, and a cache folder that cannot be used. */
  problems(): WebProblem[];
  /** What the search that finished last did. */
  last(): SearchNote | null;
  /** Counts since the source was made. */
  totals(): WebTotals;
}

// ---- Settings --------------------------------------------------------------------------------------------------

const HOW_TO_SET = "Set MORPH_HUNTER_SEARXNG_URL to a SearXNG instance, or MORPH_HUNTER_BRAVE_KEY (or MORPH_HUNTER_BRAVE_KEY_FILE) to a Brave Search API key.";

/**
 * The web source the person configured, or null when none is. Reads only the names below from `env` and
 * nothing else; throws when the settings are half given or unsafe. A key is taken from a variable or a file,
 * never from a command-line flag, where other programs on the machine could read it.
 *
 *   MORPH_HUNTER_SEARXNG_URL      a SearXNG instance: https, or http on this machine or a private network
 *   MORPH_HUNTER_BRAVE_KEY        a Brave Search API key
 *   MORPH_HUNTER_BRAVE_KEY_FILE   a file that holds the key (the variable wins when both are set)
 *   MORPH_HUNTER_WEB_CACHE        the folder pages are kept in
 *   MORPH_HUNTER_WEB_CONTACT      a way to reach you, added to the User-Agent sites see
 */
export function webSourceSettings(env: Record<string, string | undefined>): WebSourceOptions | null {
  const set = (name: string): string | undefined => env[name]?.trim() || undefined;
  const instance = set("MORPH_HUNTER_SEARXNG_URL");
  const keyFile = set("MORPH_HUNTER_BRAVE_KEY_FILE");
  const cacheDir = set("MORPH_HUNTER_WEB_CACHE"), contact = set("MORPH_HUNTER_WEB_CONTACT");
  let key = set("MORPH_HUNTER_BRAVE_KEY");

  if (!instance && !key && !keyFile) {
    if (cacheDir || contact) throw new Error(`${cacheDir ? "MORPH_HUNTER_WEB_CACHE" : "MORPH_HUNTER_WEB_CONTACT"} is set, but no search service is. ${HOW_TO_SET}`);
    return null;
  }

  const options: WebSourceOptions = {};
  if (instance) {
    let url: URL;
    try { url = new URL(instance); } catch { throw new Error("MORPH_HUNTER_SEARXNG_URL is not a web address. It should look like http://127.0.0.1:8888 or https://search.example.org."); }
    if (url.username || url.password) throw new Error("MORPH_HUNTER_SEARXNG_URL must not carry a user name or a password.");
    if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(url.hostname))) throw new Error("a SearXNG instance that is not on this machine or a private network must be reached over https.");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) !== 0 && (addressKind(host) === "link-local" || addressKind(host) === "reserved")) throw new Error("MORPH_HUNTER_SEARXNG_URL names an address that is never fetched (link-local or reserved).");
    if (url.search || url.hash) throw new Error("MORPH_HUNTER_SEARXNG_URL should be the instance itself, with nothing after a ? or a #.");
    // People paste the search page as often as the instance. Both mean the same instance.
    url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/search$/, "");
    options.searxng = { baseUrl: url.href.replace(/\/+$/, "") };
  }
  if (!key && keyFile) {
    let text: string;
    try { text = fs.readFileSync(keyFile, "utf8"); } catch { throw new Error("the key file named in MORPH_HUNTER_BRAVE_KEY_FILE could not be read."); }
    key = text.trim() || undefined;
    if (!key) throw new Error("the key file named in MORPH_HUNTER_BRAVE_KEY_FILE is empty.");
  }
  if (key) {
    // The key is never repeated in a message, whatever is wrong with it.
    if (!/^[\x21-\x7e]{1,200}$/.test(key)) throw new Error("the Brave Search key is not one line of plain characters. Check MORPH_HUNTER_BRAVE_KEY or its key file: the key alone, with no spaces or line breaks inside it.");
    options.brave = { key };
  }
  if (cacheDir) options.cacheDir = cacheDir;
  if (contact) {
    if (!/^[\x20-\x7e]{1,120}$/.test(contact) || /[()]/.test(contact)) throw new Error("MORPH_HUNTER_WEB_CONTACT should be one short line of plain characters without brackets, such as an email address or a web address.");
    options.contact = contact;
  }
  return options;
}

// ---- Who the source says it is ---------------------------------------------------------------------------------

/** The name robots.txt files are read for. */
const ROBOTS_NAME = "MorphHunter";

let knownVersion: string | null | undefined;

function ownVersion(): string | null {
  if (knownVersion !== undefined) return knownVersion;
  try {
    const pkg = JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: unknown };
    knownVersion = typeof pkg.version === "string" && /^[0-9A-Za-z.+-]{1,30}$/.test(pkg.version) ? pkg.version : null;
  } catch {
    knownVersion = null;
  }
  return knownVersion;
}

/**
 * The User-Agent every request carries: the program's own name, what it is, and that it keeps to robots.txt.
 * A contact is added only when the person gave one. It is never a browser's string.
 */
export function userAgent(version?: string | null, contact?: string): string {
  const v = version === undefined ? ownVersion() : version;
  return `${ROBOTS_NAME}${v ? `/${v}` : ""} (research assistant; respects robots.txt${contact ? `; ${contact}` : ""})`;
}

// ---- Reading one page ------------------------------------------------------------------------------------------

const HOUR = 3_600_000;
const MAX_LIMIT = 10;
/** Addresses asked of the search service. The same for every search, so results can be reused whatever the limit. */
const HITS_ASKED = 20;
const ROBOTS_FRESH_MS = 24 * HOUR;
/** A robots.txt that could not be read is tried again after this long. Until then the site is left alone. */
const ROBOTS_RETRY_MS = HOUR / 2;
/** A page that failed is not asked for again for this long. */
const FAILED_MS = HOUR / 4;
const ROBOTS_BYTES = 512_000;
const READ_TYPES = new Set(["text/html", "application/xhtml+xml", "text/plain"]);
/** An address that ends like this names a file that is never a page to read. It is not requested at all. */
const NOT_A_PAGE = /\.(pdf|docx?|xlsx?|pptx?|zip|gz|7z|rar|tar|png|jpe?g|gif|webp|mp3|mp4|mov|avi|exe|dmg|iso)$/i;
const MAX_REDIRECTS = 5;
const PDF_WHY = "it is a PDF, and only web pages and plain text are read";

/** A page as it is kept: the text a person would read, and what the page says about itself. */
type PageKept = { /** The address the page was found at in the end, after any redirect. */ url: string; type: string; title: string; text: string; published?: Stamp; modified?: Stamp; types: string[] };
type RobotsKept = { /** The status of the answer; null when there was none. */ status: number | null; body: string };

const isStamp = (v: unknown): v is Stamp => typeof v === "object" && v !== null && typeof (v as Stamp).at === "string" && Number.isFinite(Date.parse((v as Stamp).at)) && typeof (v as Stamp).day === "boolean";

/** A cache file can be damaged in ways that still parse. Anything that is not a whole page is passed over. */
function isPage(v: unknown): v is PageKept {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Partial<PageKept>;
  return typeof p.url === "string" && canonicalAddress(p.url) !== null && typeof p.type === "string" && typeof p.title === "string" && typeof p.text === "string" && p.text !== ""
    && Array.isArray(p.types) && p.types.every((t) => typeof t === "string") && (p.published === undefined || isStamp(p.published)) && (p.modified === undefined || isStamp(p.modified));
}

function isRobots(v: unknown): v is RobotsKept {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Partial<RobotsKept>;
  return (r.status === null || (typeof r.status === "number" && Number.isFinite(r.status))) && typeof r.body === "string";
}

/** The page's bytes as text, or null when they are not text. The page's own word about its encoding is used when it gives one. */
function decode(body: Buffer, contentType: string): string | null {
  let label = /charset\s*=\s*["']?([A-Za-z0-9._:-]{1,40})/i.exec(contentType)?.[1];
  if (body.length >= 3 && body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf) label = "utf-8";
  else if (body.length >= 2 && body[0] === 0xff && body[1] === 0xfe) label = "utf-16le";
  else if (body.length >= 2 && body[0] === 0xfe && body[1] === 0xff) label = "utf-16be";
  label ??= /<meta\b[^>]*?charset\s*=\s*["']?\s*([A-Za-z0-9._:-]{1,40})/i.exec(body.subarray(0, 4096).toString("latin1"))?.[1];
  // A zero byte means a picture, an archive or some other file that only claims to be text.
  if (!/^utf-?16/i.test(label ?? "") && body.subarray(0, 8192).includes(0)) return null;
  for (const name of [label, "utf-8"]) {
    if (!name) continue;
    try { return new TextDecoder(name).decode(body); } catch { /* an encoding this system does not know: try the next */ }
  }
  return null;
}

/** The moment a search is "as of": the instant given, or the end of the day when only a day was given. */
function asOfMoment(asOf: string): number {
  const stamp = readStamp(asOf, Number.MAX_SAFE_INTEGER);
  if (!stamp) throw new Error(`the date to search as of is not one the web source can read: "${String(asOf).slice(0, 40)}". Write it like 2026-06-01 or 2026-06-01T12:00:00Z.`);
  return latest(stamp);
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function summary(n: SearchNote): string {
  if (n.backend === null) return "No search service answered, so nothing was read.";
  const out = [`${count(n.documents, "document", "documents")} from ${count(n.hits, "result", "results")} (${n.backend}).`];
  if (n.undated > 0) out.push(`${count(n.undated, "undated page", "undated pages")} left out.`);
  if (n.later > 0) out.push(`${count(n.later, "page", "pages")} published after the date asked for left out.`);
  if (n.editedLater > 0) out.push(`${count(n.editedLater, "page", "pages")} changed after the date asked for left out.`);
  const other = n.leftOut.length - n.undated - n.later - n.editedLater;
  if (other > 0) out.push(`${count(other, "page", "pages")} could not be read.`);
  return out.join(" ");
}

type Read = { page: PageKept; cached: boolean } | { why: string };

class Web implements WebSource {
  readonly name = "web";
  private readonly clock: Clock;
  private readonly cache: WebCache;
  private readonly backends: Backends;
  private readonly gate: HostGate;
  private readonly slots: <T>(task: () => Promise<T>) => Promise<T>;
  private readonly agent: string;
  private readonly kinds: Record<string, SourceKind>;
  private readonly allowHosts: string[];
  private readonly limit: number;
  private readonly pageFreshMs: number;
  private readonly maxCrawlDelayMs: number;
  private readonly maxWaitMs: number;
  private readonly pageTimeoutMs: number;
  private readonly maxPageBytes: number;
  private readonly maxTextChars: number;
  private readonly minTextChars: number;
  /** Robots rules already read, by site. */
  private readonly robots = new Map<string, { at: number; until: number; policy: RobotsPolicy }>();
  private readonly askingRobots = new Map<string, Promise<RobotsPolicy>>();
  private readonly reading = new Map<string, Promise<Read>>();
  private readonly failed = new Map<string, { at: number; until: number; why: string }>();
  private readonly sums: WebTotals = { searches: 0, documents: 0, pagesFetched: 0, pagesFromCache: 0, robotsFetched: 0, undated: 0, later: 0, editedLater: 0, leftOut: 0 };
  private lastNote: SearchNote | null = null;

  constructor(o: WebSourceOptions) {
    this.clock = { now: o.now ?? realClock.now, wait: o.wait ?? realClock.wait };
    this.agent = userAgent(o.version, o.contact);
    this.cache = new WebCache(o.cacheDir ?? null, { ...(o.maxCacheEntries !== undefined ? { maxEntries: o.maxCacheEntries } : {}) });
    const common = { userAgent: this.agent, now: this.clock.now };
    const list = o.backends ?? [...(o.searxng ? [searxng({ ...o.searxng, ...common })] : []), ...(o.brave ? [brave({ ...o.brave, ...common })] : [])];
    if (list.length === 0) throw new Error(`the web source needs a search service. ${HOW_TO_SET}`);
    this.backends = new Backends(list, this.clock, this.cache, { ...(o.searchFreshMs !== undefined ? { freshMs: o.searchFreshMs } : {}) });
    this.gate = new HostGate(this.clock, o.minGapMs ?? 1000);
    this.slots = limiter(Math.max(1, Math.floor(o.concurrency ?? 3)));
    this.kinds = o.kinds ?? {};
    this.allowHosts = [...(o.allowHosts ?? [])];
    this.limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(o.limit ?? 6)));
    this.pageFreshMs = o.pageFreshMs ?? 24 * HOUR;
    this.maxCrawlDelayMs = o.maxCrawlDelayMs ?? 30_000;
    this.maxWaitMs = o.maxWaitMs ?? 10_000;
    this.pageTimeoutMs = o.pageTimeoutMs ?? 12_000;
    this.maxPageBytes = o.maxPageBytes ?? 1_500_000;
    this.maxTextChars = o.maxTextChars ?? 40_000;
    this.minTextChars = o.minTextChars ?? 200;
  }

  /** One GET to a site: in its turn for that site, after the site's pause, and as one of the few requests in the air. */
  private get(u: URL, address: string, accept: string, maxBytes: number, counted: "pagesFetched" | "robotsFetched"): ReturnType<typeof safeFetch> {
    return this.gate.run(hostPort(u), () => this.slots(async () => {
      this.sums[counted]++;
      const res = await safeFetch(address, {
        headers: { "user-agent": this.agent, accept, "accept-encoding": "identity" },
        // A redirect comes back as the answer: the next address is held to its own site's rules before it is asked for.
        allowHosts: this.allowHosts, timeoutMs: this.pageTimeoutMs, maxBytes, manualRedirects: true,
        // The time-out above is for a silent connection. This one is for the whole answer, however it trickles in.
        signal: AbortSignal.timeout(this.pageTimeoutMs * 2),
      });
      // A "slow down" is taken in before the site's next request gets its turn.
      if (res.status === 429 || res.status === 503) this.restSite(hostPort(new URL(res.url)), res.headers, res.status === 429);
      return res;
    }), this.maxWaitMs);
  }

  /** A site's rules, from memory, from the cache folder or from the site. */
  private robotsFor(u: URL): Promise<RobotsPolicy> {
    const site = u.origin, now = this.clock.now();
    const held = this.robots.get(site);
    if (held && now >= held.at && now < held.until) return Promise.resolve(held.policy);
    const kept = this.cache.get<unknown>("robots", site);
    if (kept && isRobots(kept.value)) {
      const policy = robotsPolicy(kept.value.status, kept.value.body);
      const until = kept.at + (policy.access === "closed" ? ROBOTS_RETRY_MS : ROBOTS_FRESH_MS);
      if (now >= kept.at && now < until) {
        this.robots.set(site, { at: kept.at, until, policy });
        return Promise.resolve(policy);
      }
    }
    // Several pages of one site are often wanted at once. Its rules are asked for once.
    let asking = this.askingRobots.get(site);
    if (!asking) {
      asking = this.fetchRobots(u, site).finally(() => { this.askingRobots.delete(site); });
      this.askingRobots.set(site, asking);
    }
    return asking;
  }

  private async fetchRobots(u: URL, site: string): Promise<RobotsPolicy> {
    let status: number | null = null, body = "";
    try {
      const res = await this.get(u, `${site}/robots.txt`, "text/plain,*/*;q=0.1", ROBOTS_BYTES, "robotsFetched");
      const encoding = (res.headers["content-encoding"] ?? "identity").trim().toLowerCase();
      // A compressed file cannot be read here, and rules that cannot be read are not a yes.
      status = res.status >= 200 && res.status < 300 && encoding !== "" && encoding !== "identity" ? null : res.status;
      if (status !== null && status >= 200 && status < 300) body = res.body.toString("utf8");
    } catch (e) {
      // The site is resting after a "slow down". Nothing was asked and nothing was learned.
      if (e instanceof HostBusy) throw e;
      status = null;
    }
    const at = this.clock.now();
    this.cache.put("robots", site, { status, body } satisfies RobotsKept, at);
    const policy = robotsPolicy(status, body);
    if (this.robots.size > 2000) this.robots.clear();
    this.robots.set(site, { at, until: at + (policy.access === "closed" ? ROBOTS_RETRY_MS : ROBOTS_FRESH_MS), policy });
    return policy;
  }

  /** Leave a site alone for as long as it asked, or for a minute when it asked without saying how long. */
  private restSite(host: string, headers: Record<string, string>, always: boolean): void {
    const now = this.clock.now(), asked = retryAfterMs(headers, now);
    if (asked !== undefined || always) this.gate.rest(host, now + Math.min(HOUR, asked ?? 60_000));
  }

  /** Why a page may not be fetched, or null when it may. Also learns the pause the site asks for. */
  private async refusal(u: URL): Promise<string | null> {
    const policy = await this.robotsFor(u);
    if (policy.access === "open") return null;
    if (policy.access === "closed") return `${policy.why}, so nothing is read from that site for now`;
    const verdict = robotsAllows(policy.robots, ROBOTS_NAME, u.pathname + u.search);
    if (verdict.crawlDelay !== undefined) this.gate.setGap(hostPort(u), Math.min(verdict.crawlDelay * 1000, this.maxCrawlDelayMs));
    return verdict.allowed ? null : "its site's robots.txt does not allow it";
  }

  /** Remember that a page could not be read, so that the next search does not ask the site for it again at once. */
  private fail(address: string, why: string): Read {
    const at = this.clock.now();
    if (this.failed.size > 5000) this.failed.clear();
    this.failed.set(address, { at, until: at + FAILED_MS, why });
    return { why };
  }

  /** A page by its address: from the cache when a copy is good enough, else from its site. Never throws. */
  private read(address: string, anyAge: boolean): Promise<Read> {
    const now = this.clock.now();
    const kept = this.cache.get<unknown>("page", address);
    if (kept && isPage(kept.value) && (anyAge || (now >= kept.at && now - kept.at <= this.pageFreshMs))) return Promise.resolve({ page: kept.value, cached: true });
    const failed = this.failed.get(address);
    if (failed && now >= failed.at && now < failed.until) return Promise.resolve({ why: failed.why });
    let reading = this.reading.get(address);
    if (!reading) {
      reading = this.fetchPage(address)
        .catch((e): Read => (e instanceof HostBusy
          ? { why: "its site asks for a longer pause between requests than one search waits; a later search can read it" }
          : this.fail(address, `it could not be fetched: ${reason(e)}`)))
        .finally(() => { this.reading.delete(address); });
      this.reading.set(address, reading);
    }
    return reading;
  }

  private async fetchPage(address: string): Promise<Read> {
    let u = new URL(address);
    let res: Fetched;
    // Each address on the way is looked at before it is asked for: what kind of file it names, whether it may be
    // fetched at all, and what its own site's robots.txt says. Each request waits its turn for its own site.
    for (let hop = 0; ; hop++) {
      const moved = hop > 0;
      const ending = NOT_A_PAGE.exec(u.pathname)?.[1].toLowerCase();
      if (ending !== undefined) {
        const why = ending === "pdf" ? PDF_WHY : `its address names a file that is not a web page (.${ending})`;
        return moved ? this.fail(address, `it led to another address, and there ${why}`) : { why };
      }
      // Before the site's rules are asked for: an address that is never fetched gets no request at all, not even for robots.txt.
      if (moved) await assertFetchable(u.href, this.allowHosts);
      const closed = await this.refusal(u);
      if (closed !== null) return moved ? this.fail(address, `it led to another address, and there ${closed}`) : { why: closed };

      res = await this.get(u, u.href, "text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.1", this.maxPageBytes, "pagesFetched");
      const location = res.headers.location;
      if (res.status < 300 || res.status >= 400 || !location) break;
      if (hop >= MAX_REDIRECTS) throw new FetchRefused("too many redirects");
      let next: URL;
      try { next = new URL(location, u); } catch { return this.fail(address, "it led to something that is not an address"); }
      next.hash = "";
      u = next;
    }
    const final = canonicalAddress(res.url);
    if (final === null) return this.fail(address, "it led to an address that is not read");
    if (res.status === 429 || res.status === 503) return this.fail(address, res.status === 429 ? "its site said it is getting too many requests (429)" : "its site is not answering now (503)");
    if (res.status < 200 || res.status >= 300) return this.fail(address, `its site answered ${res.status}`);

    const type = (res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!READ_TYPES.has(type)) {
      const named = type.replace(/[^a-z0-9.+/-]/g, "").slice(0, 60);
      return this.fail(address, type === "application/pdf" ? PDF_WHY : named ? `it is not a web page or plain text (${named})` : "its site did not say what kind of file it is");
    }
    const encoding = (res.headers["content-encoding"] ?? "identity").trim().toLowerCase();
    if (encoding !== "" && encoding !== "identity") return this.fail(address, "it came compressed, though it was asked for as it is");
    const raw = decode(res.body, res.headers["content-type"] ?? "");
    if (raw === null) return this.fail(address, "it is not text");

    let title = "", text: string, dates: PageDates = { types: [] };
    if (type === "text/plain") {
      text = unwrapPlain(raw, this.maxTextChars);
    } else {
      const read = htmlToText(raw, this.maxTextChars);
      title = read.title;
      text = read.text;
      dates = pageDates(raw, this.clock.now());
    }
    // Pages that are built by scripts in the browser arrive almost empty. So do sign-in walls and error pages.
    if (text.length < this.minTextChars) return this.fail(address, "it has almost no text to read");

    const page: PageKept = { url: final, type, title, text, ...(dates.published ? { published: dates.published } : {}), ...(dates.modified ? { modified: dates.modified } : {}), types: dates.types };
    const at = this.clock.now();
    this.cache.put("page", address, page, at);
    if (final !== address) this.cache.put("page", final, page, at);
    return { page, cached: false };
  }

  /** A page as a document. The id and the origin come from the address the page was found at, never from the page's own claims. */
  private document(page: PageKept, hit: Hit): { doc: Doc; published?: Stamp } {
    const origin = originOf(page.url);
    // The page's own date first; the search service's date for it only when the page gives none.
    const published = page.published ?? readStamp(hit.publishedAt, this.clock.now());
    const doc: Doc = {
      id: contentId("web", page.url),
      title: page.title || hit.title || origin,
      url: page.url,
      origin,
      kind: kindOf(new URL(page.url).hostname, page.types, this.kinds),
      ...(published ? { publishedAt: published.at } : {}),
      text: page.text,
    };
    return { doc, ...(published ? { published } : {}) };
  }

  async search(query: string, options: { asOf?: string; limit?: number } = {}): Promise<Doc[]> {
    const until = options.asOf === undefined ? undefined : asOfMoment(options.asOf);
    const asked = typeof options.limit === "number" && Number.isFinite(options.limit) ? Math.floor(options.limit) : this.limit;
    const want = Math.max(1, Math.min(MAX_LIMIT, asked));
    const note: SearchNote = {
      query, ...(options.asOf !== undefined ? { asOf: options.asOf } : {}),
      backend: null, hits: 0, documents: 0, fetched: 0, fromCache: 0, undated: 0, later: 0, editedLater: 0, leftOut: [], summary: "",
    };
    this.sums.searches++;
    const docs: Doc[] = [];
    // A search service that fails is a problem to report, not a reason to stop the research: see problems().
    const answered = await this.backends.search(query, { limit: HITS_ASKED });
    if (answered) {
      note.backend = answered.backend;
      note.hits = answered.hits.length;
      const seen = new Set<string>();
      const found: { hit: Hit; address: string }[] = [];
      for (const hit of answered.hits) {
        const address = canonicalAddress(hit.url);
        if (address === null || seen.has(address)) continue;
        seen.add(address);
        found.push({ hit, address });
      }
      const drop = (url: string, why: string): void => { if (note.leftOut.length < 40) note.leftOut.push({ url, why }); this.sums.leftOut++; };
      const ids = new Set<string>();
      // Best first, and no more pages than are needed: when some cannot be used, the next ones are tried, up to twice the number wanted.
      const most = Math.min(found.length, want * 2);
      for (let next = 0; docs.length < want && next < most;) {
        const batch = found.slice(next, Math.min(most, next + want - docs.length));
        next += batch.length;
        const reads = await Promise.all(batch.map((f) => this.read(f.address, until !== undefined)));
        for (let i = 0; i < batch.length; i++) {
          const read = reads[i], { hit, address } = batch[i];
          if ("why" in read) { drop(address, read.why); continue; }
          if (read.cached) { note.fromCache++; this.sums.pagesFromCache++; } else note.fetched++;
          const { doc, published } = this.document(read.page, hit);
          if (ids.has(doc.id)) continue; // two addresses that led to one page
          if (until !== undefined) {
            if (!published) { note.undated++; this.sums.undated++; drop(address, "it shows no publication date"); continue; }
            if (latest(published) > until) { note.later++; this.sums.later++; drop(address, "it was published after the date asked for"); continue; }
            if (read.page.modified && latest(read.page.modified) > until) { note.editedLater++; this.sums.editedLater++; drop(address, "it says it was changed after the date asked for"); continue; }
          }
          ids.add(doc.id);
          docs.push(doc);
        }
      }
    }
    note.documents = docs.length;
    note.summary = summary(note);
    this.sums.documents += docs.length;
    this.lastNote = note;
    return docs;
  }

  problems(): WebProblem[] {
    const out: WebProblem[] = this.backends.problems().map((p) => ({ part: p.backend, problem: p.problem, at: p.at, ...(p.restingUntil !== undefined ? { restingUntil: p.restingUntil } : {}) }));
    if (this.cache.problem !== null) out.push({ part: "cache", problem: this.cache.problem });
    return out;
  }

  last(): SearchNote | null { return this.lastNote === null ? null : { ...this.lastNote, leftOut: this.lastNote.leftOut.map((l) => ({ ...l })) }; }

  totals(): WebTotals { return { ...this.sums }; }
}

/**
 * A source that searches the web and reads the pages it finds. Give it the options webSourceSettings returns,
 * or build them by hand. It has no `feed`: the open web publishes nothing in a form a scan could read whole.
 */
export function webSource(options: WebSourceOptions): WebSource {
  return new Web(options);
}
