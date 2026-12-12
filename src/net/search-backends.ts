// Search services the web source can ask: a SearXNG instance the person runs or chose, and the Brave Search API
// with the person's own key. Each is called the way its documentation describes, as the program it is: no
// browser disguise, one identity, and a service that says "slow down" is left alone for as long as it asked.
//
// What a service returns is outside text: a list of addresses with titles, nothing more. A key is sent only to
// the address it was made for and never appears in an error.

import { FetchRefused, safeFetch, type Fetched } from "./safe-fetch.ts";
import { decodeEntities } from "./html.ts";
import { isLocalHost } from "../model/config.ts";
import { plain } from "../research/text.ts";
import { HostGate, type Clock } from "./polite.ts";
import type { WebCache } from "./web-cache.ts";

export type Hit = { url: string; title: string; snippet?: string; /** The date as the service gave it. Not yet checked. */ publishedAt?: string };

export interface SearchBackend {
  readonly name: string;
  /** The least time between two requests, where the service's terms or plain manners set one. */
  readonly gapMs?: number;
  search(query: string, options: { limit: number; signal?: AbortSignal }): Promise<Hit[]>;
}

/** A search service did not answer with results. The message is a plain sentence a person can act on. */
export class SearchFailed extends Error {
  /** Set when the service asked to be left alone: for how long, if it said. */
  readonly rest?: { ms?: number };
  constructor(message: string, rest?: { ms?: number }) {
    super(message);
    this.name = "SearchFailed";
    if (rest) this.rest = rest;
  }
}

type Common = { userAgent: string; timeoutMs?: number; now?: () => number };

/** "host:port" as safeFetch's allow list wants it, for a service on this machine or a private network; else nothing. */
function localAllow(base: URL): string[] {
  if (!isLocalHost(base.hostname)) return [];
  return [`${base.hostname.replace(/^\[|\]$/g, "")}:${base.port || (base.protocol === "https:" ? "443" : "80")}`];
}

const clean = (text: unknown, max: number): string => (typeof text === "string" ? plain(decodeEntities(text.replace(/<[^>]*>/g, ""))).slice(0, max) : "");

function webAddress(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try { const u = new URL(raw); return u.protocol === "http:" || u.protocol === "https:" ? u.href : null; } catch { return null; }
}

/** How long a service asked to be left alone, from its Retry-After header: seconds, or a date. */
export function retryAfterMs(headers: Record<string, string>, now: number): number | undefined {
  const raw = headers["retry-after"]?.trim();
  if (!raw) return undefined;
  if (/^\d{1,9}$/.test(raw)) return Number(raw) * 1000;
  const when = Date.parse(raw);
  return Number.isFinite(when) ? Math.max(0, when - now) : undefined;
}

/** Why a request failed, in a few plain words. */
export function reason(e: unknown): string {
  if (e instanceof FetchRefused) return e.message;
  const err = e as NodeJS.ErrnoException;
  if (err?.name === "AbortError" || err?.name === "TimeoutError") return "it took too long to answer";
  if (err?.code === "ECONNREFUSED") return "nothing is listening at that address";
  if (err?.code === "ENOTFOUND" || err?.code === "EAI_AGAIN") return "its name could not be found";
  return (err?.message ?? "the request failed").slice(0, 160);
}

type Asked = { res: Fetched; json: unknown };

/** One GET to a search service. Throws SearchFailed for a refusal to connect, a rate limit or a compressed body. */
async function ask(service: string, url: string, headers: Record<string, string>, base: URL, o: Common & { maxRedirects: number; signal?: AbortSignal }): Promise<Asked> {
  let res: Fetched;
  const idleMs = o.timeoutMs ?? 15_000;
  // The time-out given to safeFetch is for a silent connection. This one is for the whole answer, however it trickles in.
  const deadline = AbortSignal.timeout(idleMs * 2);
  try {
    res = await safeFetch(url, {
      headers: { "user-agent": o.userAgent, accept: "application/json", "accept-encoding": "identity", ...headers },
      allowHosts: localAllow(base), timeoutMs: idleMs, maxBytes: 2_000_000, maxRedirects: o.maxRedirects,
      signal: o.signal ? AbortSignal.any([o.signal, deadline]) : deadline,
    });
  } catch (e) {
    if (e instanceof FetchRefused && /too many redirects/.test(e.message)) throw new SearchFailed(`${service} answered with a redirect to another address, which is not followed.`);
    const local = base.hostname === "localhost" ? " If it runs on this machine, try 127.0.0.1 in place of localhost." : "";
    throw new SearchFailed(`${service} could not be reached: ${reason(e)}.${local}`);
  }
  if (res.status === 429) throw new SearchFailed(`${service} said it is getting too many requests (429). It is left alone for a while.`, { ms: retryAfterMs(res.headers, (o.now ?? Date.now)()) ?? rateLimitReset(res.headers) });
  let json: unknown;
  const encoding = (res.headers["content-encoding"] ?? "identity").toLowerCase();
  if (encoding === "identity" || encoding === "") {
    try { json = JSON.parse(res.body.toString("utf8")) as unknown; } catch { json = undefined; }
  }
  return { res, json };
}

/**
 * Seconds until a rate limit opens again, from the X-RateLimit headers Brave documents: one figure per window
 * ("1, 1419704"), matched with what is left in each ("0, 14999"). The window that has run out is the one to wait for.
 */
function rateLimitReset(headers: Record<string, string>): number | undefined {
  const numbers = (name: string): number[] => (headers[name] ?? "").split(",").map((x) => x.trim()).filter((x) => /^\d+(\.\d+)?$/.test(x)).map(Number);
  const reset = numbers("x-ratelimit-reset"), left = numbers("x-ratelimit-remaining");
  if (reset.length === 0) return undefined;
  const spent = reset.filter((_r, i) => left[i] === 0);
  return (spent.length > 0 ? Math.max(...spent) : Math.min(...reset)) * 1000;
}

export type SearxngOptions = Common & { /** The instance itself, such as "http://127.0.0.1:8888" or "https://search.example.org". */ baseUrl: string };

const JSON_OFF = "Many instances turn the JSON format off. On your own instance, add json to the formats under search in settings.yml; otherwise choose an instance that offers it.";

export function searxng(options: SearxngOptions): SearchBackend {
  const base = new URL(options.baseUrl.replace(/\/+$/, ""));
  return {
    name: "searxng",
    // An instance on this machine is the person's own. Anyone else's is asked no more than once a second.
    gapMs: isLocalHost(base.hostname) ? 0 : 1000,
    async search(query, { limit, signal }) {
      const url = `${base.href.replace(/\/+$/, "")}/search?q=${encodeURIComponent(plain(query).slice(0, 400))}&format=json`;
      const { res, json } = await ask("SearXNG", url, {}, base, { ...options, maxRedirects: 3, ...(signal ? { signal } : {}) });
      if (res.status === 403) throw new SearchFailed(`SearXNG refused the search (403). ${JSON_OFF}`);
      if (res.status < 200 || res.status >= 300) throw new SearchFailed(`SearXNG answered ${res.status} and no results.`);
      const body = json as { results?: unknown; unresponsive_engines?: unknown } | undefined;
      if (body === undefined || body === null || typeof body !== "object") throw new SearchFailed(`SearXNG answered with something that is not JSON. ${JSON_OFF}`);
      if (!Array.isArray(body.results)) throw new SearchFailed("SearXNG answered, but not with a list of results.");
      const hits: Hit[] = [];
      for (const r of body.results as Record<string, unknown>[]) {
        const url = webAddress(r?.url);
        if (!url) continue;
        const snippet = clean(r.content, 500);
        hits.push({ url, title: clean(r.title, 300), ...(snippet ? { snippet } : {}), ...(typeof r.publishedDate === "string" && r.publishedDate ? { publishedAt: r.publishedDate } : {}) });
        if (hits.length >= limit) break;
      }
      // An instance whose own engines are all failing answers with an empty list. That is not "nothing was found".
      if (hits.length === 0 && Array.isArray(body.unresponsive_engines) && body.unresponsive_engines.length > 0) throw new SearchFailed("SearXNG found nothing, and says the search engines behind it did not answer.");
      return hits;
    },
  };
}

export type BraveOptions = Common & {
  key: string;
  /** For tests only: where the API is. Never read from the environment. */
  baseUrl?: string;
};

export const BRAVE_API = "https://api.search.brave.com";

export function brave(options: BraveOptions): SearchBackend {
  const base = new URL((options.baseUrl ?? BRAVE_API).replace(/\/+$/, ""));
  const key = options.key;
  /** Whatever a service or a library puts in a message, the key is not left in it. */
  const hide = (text: string): string => (key ? text.split(key).join("[key]") : text);
  return {
    name: "brave",
    // The free plan allows one request a second.
    gapMs: 1000,
    async search(query, { limit, signal }) {
      try {
        // The API takes at most 400 characters and 50 words.
        const q = plain(query).slice(0, 400).split(" ").slice(0, 50).join(" ");
        const url = `${base.href.replace(/\/+$/, "")}/res/v1/web/search?q=${encodeURIComponent(q)}&count=${Math.max(1, Math.min(20, limit))}`;
        // No redirect is followed: the key goes to the address it was made for and to no other.
        const { res, json } = await ask("Brave Search", url, { "x-subscription-token": key }, base, { ...options, maxRedirects: 0, ...(signal ? { signal } : {}) });
        if (res.status === 401 || res.status === 403) throw new SearchFailed(`Brave Search did not accept the key (${res.status}). Check the key in MORPH_HUNTER_BRAVE_KEY or its key file.`);
        if (res.status === 422) throw new SearchFailed("Brave Search did not accept the search as it was written (422).");
        if (res.status < 200 || res.status >= 300) throw new SearchFailed(`Brave Search answered ${res.status} and no results.`);
        const body = json as { web?: { results?: unknown } } | undefined;
        if (body === undefined || body === null || typeof body !== "object") throw new SearchFailed("Brave Search answered with something that is not JSON.");
        const results = body.web?.results;
        // A search with no web results comes back without the "web" part at all.
        if (results === undefined) return [];
        if (!Array.isArray(results)) throw new SearchFailed("Brave Search answered, but not with a list of results.");
        const hits: Hit[] = [];
        for (const r of results as Record<string, unknown>[]) {
          const url = webAddress(r?.url);
          if (!url) continue;
          const snippet = clean(r.description, 500);
          const date = typeof r.page_age === "string" && r.page_age ? r.page_age : typeof r.age === "string" && r.age ? r.age : undefined;
          hits.push({ url, title: clean(r.title, 300), ...(snippet ? { snippet } : {}), ...(date ? { publishedAt: date } : {}) });
          if (hits.length >= limit) break;
        }
        return hits;
      } catch (e) {
        if (e instanceof SearchFailed) throw new SearchFailed(hide(e.message), e.rest);
        throw new SearchFailed(hide(`Brave Search could not be asked: ${reason(e)}.`));
      }
    },
  };
}

// ---- Asking several in turn ------------------------------------------------------------------------------------

export type BackendProblem = { backend: string; /** A plain sentence. */ problem: string; /** When it was seen. */ at: string; /** Set while the service is being left alone. */ restingUntil?: string };

export type BackendsOptions = {
  /** How long results for one query are reused. Default one hour. */
  freshMs?: number;
  /** How long to leave a service alone when it asks for fewer requests and does not say for how long. Default one minute. */
  restMs?: number;
  /** The longest a service is left alone on its own word. Default one hour; it is then asked once and may say so again. */
  restCapMs?: number;
};

export type Answered = { backend: string; hits: Hit[]; /** True when the hits were kept from an earlier request. */ cached: boolean };

/**
 * Several search services, asked in order: the first that answers is used. One that fails is passed over and
 * its reason kept; one that asked for fewer requests is not asked again until the time it named has passed.
 */
export class Backends {
  readonly list: SearchBackend[];
  private readonly clock: Clock;
  private readonly cache: WebCache;
  private readonly gate: HostGate;
  private readonly freshMs: number;
  private readonly restMs: number;
  private readonly restCapMs: number;
  private readonly resting = new Map<string, number>();
  private readonly failing = new Map<string, BackendProblem>();

  constructor(list: SearchBackend[], clock: Clock, cache: WebCache, options: BackendsOptions = {}) {
    this.list = list;
    this.clock = clock;
    this.cache = cache;
    this.gate = new HostGate(clock, 0);
    for (const b of list) this.gate.setGap(b.name, b.gapMs ?? 0);
    this.freshMs = options.freshMs ?? 3_600_000;
    this.restMs = options.restMs ?? 60_000;
    this.restCapMs = options.restCapMs ?? 3_600_000;
  }

  private restingUntil(name: string): number {
    const held = this.resting.get(name);
    if (held !== undefined) return held;
    // A rest outlives the program that was told to rest, when there is a folder to remember it in.
    const kept = this.cache.get<{ until?: unknown }>("rest", name)?.value.until;
    const until = typeof kept === "number" && Number.isFinite(kept) ? kept : 0;
    this.resting.set(name, until);
    return until;
  }

  /** Hits for a query from the first service that answers, or null when none did. Never throws. */
  async search(query: string, options: { limit: number; signal?: AbortSignal }): Promise<Answered | null> {
    for (const b of this.list) {
      const key = `${b.name}\n${options.limit}\n${plain(query)}`;
      const kept = this.cache.get<Hit[]>("search", key);
      if (kept && Array.isArray(kept.value) && this.clock.now() - kept.at <= this.freshMs && this.clock.now() >= kept.at) return { backend: b.name, hits: kept.value, cached: true };
      const now = this.clock.now(), until = this.restingUntil(b.name);
      if (until > now) {
        const was = this.failing.get(b.name);
        this.failing.set(b.name, { backend: b.name, problem: was?.problem ?? `${b.name} asked for fewer requests and is being left alone.`, at: was?.at ?? new Date(now).toISOString(), restingUntil: new Date(until).toISOString() });
        continue;
      }
      try {
        const hits = await this.gate.run(b.name, () => b.search(query, options));
        this.failing.delete(b.name);
        this.cache.put("search", key, hits, this.clock.now());
        return { backend: b.name, hits, cached: false };
      } catch (e) {
        const at = this.clock.now();
        const problem: BackendProblem = { backend: b.name, problem: e instanceof SearchFailed ? e.message : `${b.name} failed: ${reason(e)}.`, at: new Date(at).toISOString() };
        if (e instanceof SearchFailed && e.rest) {
          const until = at + Math.min(this.restCapMs, Math.max(1000, e.rest.ms ?? this.restMs));
          this.resting.set(b.name, until);
          this.cache.put("rest", b.name, { until }, at);
          problem.restingUntil = new Date(until).toISOString();
        }
        this.failing.set(b.name, problem);
      }
    }
    return null;
  }

  /** The services that are failing now, each with the reason last seen. One that has answered since is not listed. */
  problems(): BackendProblem[] {
    const now = this.clock.now();
    return [...this.failing.values()].map((p) => {
      if (p.restingUntil === undefined || Date.parse(p.restingUntil) > now) return { ...p };
      const { restingUntil: _over, ...rest } = p;
      return rest;
    });
  }
}
