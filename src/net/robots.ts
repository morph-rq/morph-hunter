// A site's robots.txt, read as RFC 9309 describes, and the one question it answers: may this program fetch
// this path? The file is the site's own rule about its own pages. It is obeyed for pages; it is never read as
// an instruction about anything else.

export type RobotsRule = { allow: boolean; pattern: string };
export type RobotsGroup = { /** Lower case, as written after "User-agent:". */ agents: string[]; rules: RobotsRule[]; /** Seconds. */ crawlDelay?: number };
export type Robots = { groups: RobotsGroup[] };

const MAX_LINES = 20_000, MAX_RULES = 5_000;
/** Spellings of the three keys that are common enough to be meant. Reading them obeys more, never less. */
const KEYS: Record<string, "agent" | "allow" | "disallow" | "delay"> = {
  "user-agent": "agent", useragent: "agent", "user agent": "agent",
  allow: "allow",
  disallow: "disallow", dissallow: "disallow", dissalow: "disallow", disalow: "disallow", diasllow: "disallow", disallaw: "disallow",
  "crawl-delay": "delay", crawldelay: "delay", "crawl delay": "delay",
};

const UNRESERVED = /^[A-Za-z0-9._~-]$/;

/**
 * One spelling for a path or a pattern, so that "/caf%c3%a9", "/caf%C3%A9" and "/café" are the same thing:
 * anything outside printable ASCII is percent-encoded, and an escape that stands for a plain letter is undone.
 */
function normal(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    out += code > 0x7e || code < 0x21 ? [...Buffer.from(ch, "utf8")].map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join("") : ch;
  }
  return out.replace(/%([0-9a-fA-F]{2})/g, (_whole, hex: string) => {
    const ch = String.fromCharCode(parseInt(hex, 16));
    return UNRESERVED.test(ch) ? ch : `%${hex.toUpperCase()}`;
  });
}

/** Read a robots.txt. Lines that are not understood are skipped; nothing in the file can make this throw. */
export function parseRobots(text: string): Robots {
  const groups: RobotsGroup[] = [];
  let group: RobotsGroup | null = null;
  // True while the lines that name a group's agents are still being read: the next rule closes the list.
  let naming = false, lines = 0, rules = 0;
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (const raw of body.split(/\r\n|\r|\n/)) {
    if (++lines > MAX_LINES || rules > MAX_RULES) break;
    const hash = raw.indexOf("#");
    const line = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = KEYS[line.slice(0, colon).trim().toLowerCase()];
    const value = line.slice(colon + 1).trim();
    if (key === undefined) continue; // "Sitemap:" and the like say nothing about what may be fetched
    if (key === "agent") {
      if (!group || !naming) { group = { agents: [], rules: [] }; groups.push(group); naming = true; }
      if (value) group.agents.push(value.toLowerCase());
      continue;
    }
    naming = false;
    if (!group) continue; // a rule before any agent line belongs to nobody
    if (key === "delay") {
      const seconds = Number(value);
      if (value !== "" && Number.isFinite(seconds) && seconds >= 0) group.crawlDelay = Math.max(group.crawlDelay ?? 0, seconds);
      continue;
    }
    if (value === "") continue; // "Disallow:" with nothing after it closes nothing
    // A pattern is a path. One written without its leading slash is read as if it had it, which closes more.
    const pattern = normal(/^[/*]/.test(value) ? value : `/${value}`).replace(/\*{2,}/g, "*");
    group.rules.push({ allow: key === "allow", pattern });
    rules++;
  }
  return { groups };
}

/** Does a pattern cover a path? `*` stands for any run of characters; `$` at the very end means "and nothing after". */
function covers(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  if (parts.length === 1) return !anchored || path.length === at;
  for (let i = 1; i < parts.length - 1; i++) {
    const found = path.indexOf(parts[i], at);
    if (found < 0) return false;
    at = found + parts[i].length;
  }
  const last = parts[parts.length - 1];
  if (!anchored) return path.indexOf(last, at) >= 0;
  return path.length - last.length >= at && path.endsWith(last);
}

/**
 * The rules that apply to one program. A group that names the program outranks the group for everyone (`*`);
 * a group whose name is exactly the program's outranks one that only contains it. Groups of the same rank are
 * read as one, as the RFC asks.
 */
function chosen(robots: Robots, agent: string): { rules: RobotsRule[]; crawlDelay?: number } {
  const token = agent.toLowerCase();
  const rank = (g: RobotsGroup): number => Math.max(-1, ...g.agents.map((a) => (a === "*" ? 0 : (/^[a-z_-]+/.exec(a)?.[0] ?? "") === token ? 2 : a.includes(token) ? 1 : -1)));
  const best = Math.max(-1, ...robots.groups.map(rank));
  const rules: RobotsRule[] = [];
  let crawlDelay: number | undefined;
  if (best < 0) return { rules };
  for (const g of robots.groups) {
    if (rank(g) !== best) continue;
    rules.push(...g.rules);
    if (g.crawlDelay !== undefined) crawlDelay = Math.max(crawlDelay ?? 0, g.crawlDelay);
  }
  return { rules, ...(crawlDelay !== undefined ? { crawlDelay } : {}) };
}

export type RobotsVerdict = { allowed: boolean; /** Seconds the site asks for between requests. */ crawlDelay?: number; /** The line that decided, for a person to read. */ rule?: string };

/**
 * May `agent` fetch `path` (the path with its query, as in "/a/b?c=1")? The longest matching pattern decides;
 * when an Allow and a Disallow of the same length both match, Allow does. No matching rule means yes.
 */
export function robotsAllows(robots: Robots, agent: string, path: string): RobotsVerdict {
  const { rules, crawlDelay } = chosen(robots, agent);
  const target = normal(path.startsWith("/") ? path : `/${path}`);
  let best: RobotsRule | null = null;
  for (const r of rules) {
    if (!covers(r.pattern, target)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow && !best.allow)) best = r;
  }
  return {
    allowed: best ? best.allow : true,
    ...(crawlDelay !== undefined ? { crawlDelay } : {}),
    ...(best ? { rule: `${best.allow ? "Allow" : "Disallow"}: ${best.pattern}` } : {}),
  };
}

export type RobotsPolicy =
  | { access: "rules"; robots: Robots }
  /** The site has no robots.txt: nothing is closed. */
  | { access: "open" }
  /** The rules could not be read, so nothing on the host is fetched for now. */
  | { access: "closed"; why: string };

/**
 * What a host's answer for /robots.txt means. No file (404 and most other 4xx) closes nothing. A server that
 * is failing, or one that would not show the file, is treated as closed: not knowing the rules is not a yes.
 * `status` is null when the host could not be reached at all.
 */
export function robotsPolicy(status: number | null, body: string): RobotsPolicy {
  if (status === null) return { access: "closed", why: "its robots.txt could not be reached" };
  if (status >= 200 && status < 300) return { access: "rules", robots: parseRobots(body) };
  if (status === 401 || status === 403) return { access: "closed", why: `it would not show its robots.txt (${status})` };
  if (status === 429) return { access: "closed", why: "it asked for fewer requests when its robots.txt was read" };
  if (status >= 400 && status < 500) return { access: "open" };
  return { access: "closed", why: `its robots.txt could not be read (${status})` };
}
