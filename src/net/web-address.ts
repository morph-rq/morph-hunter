// What an address says about a page before anything is fetched: one spelling for it, who is behind it, and how
// much standing its host has. All of it is read from the address alone. Nothing a page says about itself can
// change the address it is known by.

import type { SourceKind } from "../world/types.ts";

/** Query parameters that track where a visitor came from and change nothing about the page. */
const TRACKING = /^(?:utm_[a-z0-9_]+|gclid|gclsrc|dclid|gbraid|wbraid|fbclid|msclkid|yclid|twclid|igshid|mc_cid|mc_eid|_ga|_gl|_hsenc|_hsmi|mkt_tok|oly_anon_id|oly_enc_id|vero_id)$/i;

/**
 * One spelling for a web address: the host in lower case, no fragment, no tracking parameters, no default port.
 * Null for anything that is not a plain http or https address (or carries a user name), which is never fetched.
 * The path and the other parameters are left exactly as they are: on many sites they are case-sensitive.
 */
export function canonicalAddress(address: string): string | null {
  if (typeof address !== "string" || address.length > 2000) return null;
  let u: URL;
  try { u = new URL(address.trim()); } catch { return null; }
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password || !u.hostname) return null;
  u.hash = "";
  const kept = [...u.searchParams.entries()].filter(([name]) => !TRACKING.test(name));
  if (kept.length !== [...u.searchParams.keys()].length) {
    // Rebuilt only when something was removed, so an address with nothing to remove keeps its exact spelling.
    u.search = kept.map(([k, v]) => (v === "" ? encodeURIComponent(k) : `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)).join("&");
  }
  // A bare "?" with nothing after it is not part of the address.
  if (u.search === "") u.search = "";
  return u.href;
}

/**
 * Who is behind a page, as far as its address shows: the host without a leading "www.". No list of public
 * suffixes is used, so "news.example.com" and "example.com" count as two origins, and so do two blogs on one
 * blogging service. The port is left out: one machine is one party.
 */
export function originOf(address: string): string {
  try { return new URL(address).hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/^www\.(?=[^.]+\.)/, ""); } catch { return "unknown"; }
}

/** "host:port" with the port always written, as safeFetch's allow list and the per-host pause name a host. */
export function hostPort(u: URL): string {
  return `${u.hostname.toLowerCase()}:${u.port || (u.protocol === "https:" ? "443" : "80")}`;
}

/**
 * Hosts under names that only a government can register: .gov and .mil, the "gov", "gouv" and "gob" second
 * levels of country domains, and a few named ones. A site cannot give itself one of these, which is why they
 * alone may make a page "official". What a page says about itself can make it "press" or "community" at most.
 */
const GOVERNMENT = /(?:^|\.)(?:gov|mil|(?:gov|gouv|gob)\.[a-z]{2}|govt\.nz|go\.(?:jp|kr|id|th)|gc\.ca|canada\.ca|europa\.eu|admin\.ch|bund\.de)$/;

export function isGovernmentHost(host: string): boolean {
  return GOVERNMENT.test(host.toLowerCase());
}

/**
 * The standing of a page from the open web. Deliberately low: an unknown site is "unknown", which the world
 * model weighs as a coin flip.
 *  - a host the person vouched for (`trusted`, the host itself or anything under it) gets the kind they named;
 *  - a government host gets "official";
 *  - a page whose structured data says it is a forum thread, a question page or a social post is "community";
 *  - a page whose structured data says it is a news article is "press". That is the page's own word, so it is
 *    worth only the modest standing press has, and never more;
 *  - everything else is "unknown". "market", "research" and "promotional" are never given here.
 */
export function kindOf(host: string, types: string[], trusted: Record<string, SourceKind> = {}): SourceKind {
  const h = host.toLowerCase().replace(/^www\./, "");
  for (const [name, kind] of Object.entries(trusted)) {
    const n = name.toLowerCase().replace(/^www\./, "");
    if (n && (h === n || h.endsWith(`.${n}`))) return kind;
  }
  if (isGovernmentHost(h)) return "official";
  if (types.some((t) => t === "discussionforumposting" || t === "qapage" || t === "socialmediaposting")) return "community";
  if (types.some((t) => t.endsWith("newsarticle"))) return "press";
  return "unknown";
}
