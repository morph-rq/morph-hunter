// Fetching an address that came from outside (a search result, a page, a model) without letting it reach this
// machine or the network around it. Each hop is resolved, every address it resolves to is classified, and the
// connection is made to the address that was checked, not to the name a second time.

import http from "node:http";
import https from "node:https";
import net from "node:net";
import dns from "node:dns";

export type AddressKind = "public" | "loopback" | "private" | "link-local" | "reserved";

function v4Kind(ip: string): AddressKind {
  const [a, b, c] = ip.split(".").map(Number);
  if (a === 127) return "loopback";
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return "private";
  if (a === 169 && b === 254) return "link-local";
  if (a === 0 || a >= 224 || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)) return "reserved";
  return "public";
}

/**
 * What kind of place an IP address is. Anything not plainly public is treated as not public. An IPv6 address that
 * carries an IPv4 address (mapped, translated, IPv4-compatible, 6to4, NAT64) is judged by the address it carries,
 * however it is written: a URL parser turns "::127.0.0.1" into "::7f00:1" before anything here sees it.
 */
export function addressKind(ip: string): AddressKind {
  const family = net.isIP(ip);
  if (family === 4) return v4Kind(ip);
  if (family !== 6) return "reserved";
  let lower = ip.toLowerCase().replace(/%.*$/, "");
  // A dotted tail is the last two groups written another way.
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(lower);
  if (dotted) lower = `${dotted[1]}${((Number(dotted[2]) << 8) | Number(dotted[3])).toString(16)}:${((Number(dotted[4]) << 8) | Number(dotted[5])).toString(16)}`;
  // Expand to eight groups.
  const [head, tail = ""] = lower.split("::");
  const h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  const groups = lower.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  if (groups.length !== 8) return "reserved";
  const g = groups.map((x) => parseInt(x || "0", 16));
  if (g.some((x) => !Number.isInteger(x) || x < 0 || x > 0xffff)) return "reserved";
  const zero = (from: number, to: number): boolean => g.slice(from, to).every((x) => x === 0);
  const carried = (hi: number, lo: number): AddressKind => v4Kind(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  if (zero(0, 8)) return "reserved";
  if (zero(0, 7) && g[7] === 1) return "loopback";
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-translated (::ffff:0:a.b.c.d): the IPv4 host itself.
  if (zero(0, 5) && g[5] === 0xffff) return carried(g[6], g[7]);
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return carried(g[6], g[7]);
  // NAT64: the well-known prefix carries the address in its last two groups. Its local-use neighbours are not public.
  if (g[0] === 0x64 && g[1] === 0xff9b) return zero(2, 6) ? carried(g[6], g[7]) : "reserved";
  // 6to4: the second and third groups are the IPv4 address of the relay's far end.
  if (g[0] === 0x2002) return carried(g[1], g[2]);
  // The rest of ::/8. IPv4-compatible addresses (::a.b.c.d) live here; they are long retired, so one that carries
  // a public address is still not a public host, and one that carries a private address is that private host.
  if ((g[0] & 0xff00) === 0) {
    const inside = zero(0, 6) ? carried(g[6], g[7]) : "reserved";
    return inside === "public" ? "reserved" : inside;
  }
  if ((g[0] & 0xfe00) === 0xfc00) return "private";
  if ((g[0] & 0xffc0) === 0xfe80) return "link-local";
  // Site-local, retired in 2004 and still routed inside some networks.
  if ((g[0] & 0xffc0) === 0xfec0) return "private";
  if ((g[0] & 0xff00) === 0xff00) return "reserved";
  // Discard-only (100::/64), protocol assignments (2001::/23, Teredo among them), documentation (2001:db8::/32).
  if (g[0] === 0x100 && zero(1, 4)) return "reserved";
  if (g[0] === 0x2001 && g[1] < 0x200) return "reserved";
  if (g[0] === 0x2001 && g[1] === 0x0db8) return "reserved";
  return "public";
}

export class FetchRefused extends Error {
  constructor(message: string) { super(message); this.name = "FetchRefused"; }
}

export type SafeFetchOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Stop reading after this many bytes. */
  maxBytes?: number;
  maxRedirects?: number;
  /**
   * Hand a redirect back as the answer instead of following it. For a caller with rules of its own about where
   * it may go next (a site's robots.txt, a pause between requests to one site): it looks at each address before
   * that address is asked for, and asks for it through here again.
   */
  manualRedirects?: boolean;
  /**
   * Hosts on this machine or a private network that may be reached, as "host:port". For tests against a local
   * server, and for services the person themselves pointed Morph Hunter at. Never filled from fetched content.
   */
  allowHosts?: string[];
  signal?: AbortSignal;
};

export type Fetched = { status: number; url: string; headers: Record<string, string>; body: Buffer; truncated: boolean };

/** Resolve a host and refuse it unless every address is public (or the host was allowed by name). */
async function checked(url: URL, allow: string[]): Promise<{ address: string; family: number }> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new FetchRefused(`only http and https addresses are fetched, not ${url.protocol}`);
  if (url.username || url.password) throw new FetchRefused("addresses that carry a user name or password are not fetched");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const allowed = allow.includes(`${host}:${port}`) || allow.includes(`${url.hostname}:${port}`);
  const addresses = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await dns.promises.lookup(host, { all: true, verbatim: true });
  if (addresses.length === 0) throw new FetchRefused(`${host} does not resolve`);
  for (const a of addresses) {
    const kind = addressKind(a.address);
    if (kind === "link-local" || kind === "reserved") throw new FetchRefused(`${host} resolves to a ${kind} address, which is never fetched`);
    if (kind !== "public" && !allowed) throw new FetchRefused(`${host} resolves to a ${kind} address on this machine or network`);
  }
  return addresses[0];
}

function once(url: URL, pinned: { address: string; family: number }, o: SafeFetchOptions): Promise<Fetched> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const maxBytes = o.maxBytes ?? 2_000_000;
    const req = lib.request(url, {
      method: o.method ?? "GET",
      headers: { "user-agent": "morph-hunter", accept: "*/*", ...(o.headers ?? {}), ...(o.body !== undefined ? { "content-length": String(Buffer.byteLength(o.body)) } : {}) },
      // Connect to the address that was checked. The name is not resolved again.
      lookup: (_host, options, callback) => {
        const cb = callback as (err: Error | null, address: string | { address: string; family: number }[], family?: number) => void;
        if (typeof options === "object" && options !== null && (options as { all?: boolean }).all) cb(null, [pinned]);
        else cb(null, pinned.address, pinned.family);
      },
      timeout: o.timeoutMs ?? 15_000,
      ...(o.signal ? { signal: o.signal } : {}),
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0, truncated = false;
      res.on("data", (c: Buffer) => {
        if (truncated) return;
        size += c.length;
        if (size > maxBytes) { truncated = true; chunks.push(c.subarray(0, c.length - (size - maxBytes))); res.destroy(); finish(); }
        else chunks.push(c);
      });
      const finish = (): void => {
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(", ") : v;
        resolve({ status: res.statusCode ?? 0, url: url.href, headers, body: Buffer.concat(chunks), truncated });
      };
      res.on("end", () => { if (!truncated) finish(); });
      res.on("error", (e) => { if (!truncated) reject(e); });
    });
    req.on("timeout", () => req.destroy(new Error(`no answer from ${url.hostname} in time`)));
    req.on("error", reject);
    if (o.body !== undefined) req.write(o.body);
    req.end();
  });
}

/**
 * The checks made before anything is sent to an address, without sending anything: throws FetchRefused for an
 * address safeFetch would not fetch. For a caller that wants to know before it does other work for that address.
 */
export async function assertFetchable(address: string, allowHosts: string[] = []): Promise<void> {
  let url: URL;
  try { url = new URL(address); } catch { throw new FetchRefused(`"${address.slice(0, 80)}" is not an address`); }
  await checked(url, allowHosts);
}

/**
 * Fetch one address. Redirects are followed only for GET and HEAD, each hop checked like the first; a request
 * that sends something is never sent on to an address it was not made out to.
 */
export async function safeFetch(address: string, options: SafeFetchOptions = {}): Promise<Fetched> {
  let url: URL;
  try { url = new URL(address); } catch { throw new FetchRefused(`"${address.slice(0, 80)}" is not an address`); }
  const method = (options.method ?? "GET").toUpperCase();
  const follow = method === "GET" || method === "HEAD";
  for (let hop = 0; ; hop++) {
    const pinned = await checked(url, options.allowHosts ?? []);
    const res = await once(url, pinned, { ...options, method });
    const location = res.headers.location;
    if (!follow || options.manualRedirects || res.status < 300 || res.status >= 400 || !location) return res;
    if (hop >= (options.maxRedirects ?? 5)) throw new FetchRefused("too many redirects");
    url = new URL(location, url);
  }
}
