// Track A worlds: made-up people, made-up markets and made-up pages, generated from a seed, with the truth known.
//
// A world is a person (what they own, what they can do, their time and money), the true value of every input of
// every opportunity that person could take up, and a set of pages that report the market's figures with noise.
// Some pages are written by someone selling something and overstate. One page per opportunity is dated after the
// day of the hunt and must never be read.
//
// What this track cannot show: the truth here follows the same formulas the system uses (the opportunity
// templates). It measures how well the system decides when its model of an opportunity is the right shape and
// only the values are unknown. Whether the shapes are right for the real world is a question for other tracks.

import type { Doc } from "../src/research/types.ts";
import type { SourceKind } from "../src/world/types.ts";
import { makeRng, hashSeed, type Rng } from "../src/core/rng.ts";
import { PhiInv, logit, sigmoid } from "../src/core/math.ts";
import { clamp } from "../src/core/util.ts";
import { distQuantile } from "../src/econ/dist.ts";
import { TEMPLATES, an, type Binding } from "../src/genome/templates.ts";

/**
 * How the truth relates to what the system assumes.
 * - matched: inputs nobody reports are drawn from the templates' own reference classes; the person gets what the market gets.
 * - dispersed: as matched, but the person's own price and take-up differ from the market's, as one person's do.
 * - harsh: the reference classes are too hopeful for this world: take-up is lower and costs are higher than they say.
 */
export type Regime = "matched" | "dispersed" | "harsh";
export const REGIMES: Regime[] = ["matched", "dispersed", "harsh"];

export type PromoStyle = "none" | "loud" | "labelled" | "astroturf";

export type Planted = {
  docId: string;
  quantity: string;
  /** The figure as the page prints it. */
  value: number;
  /** False for a page that overstates on purpose. */
  honest: boolean;
  /** Dated after the day of the hunt. */
  future: boolean;
};

export type Item = {
  kind: "rental" | "service";
  template: string;
  /** What the template was built from, so the same opportunity can be built again to work out what it really pays. */
  binding: Binding;
  /** The template's requirements this person already meets. */
  owned: string[];
  /** Words the opportunity's title contains. */
  label: string;
  /** What this person would really get, for every input the world decides. */
  truth: Record<string, number>;
  /** What the market as a whole gets, for the inputs pages report. */
  market: Record<string, number>;
  planted: Planted[];
  promo: PromoStyle;
};

export type BenchWorld = {
  seed: number;
  regime: Regime;
  now: string;
  message: string;
  hourly: number;
  capital: number;
  weeklyHours: number;
  docs: Doc[];
  items: Item[];
};

export const NOW = "2026-12-01T09:00:00.000Z";
const CURRENCY = "GBP";

type Asset = { label: string; unit: "day" | "hour"; capacity: number; rate: [number, number]; runShare: [number, number] };
// Labels are the ones the profile reader gives these things, so the title and the search terms use the same words.
const ASSETS: Asset[] = [
  { label: "camera", unit: "day", capacity: 12, rate: [30, 130], runShare: [0.03, 0.2] },
  { label: "drone", unit: "day", capacity: 12, rate: [25, 90], runShare: [0.03, 0.2] },
  { label: "3D printer", unit: "day", capacity: 12, rate: [8, 40], runShare: [0.08, 0.3] },
  { label: "laser cutter", unit: "day", capacity: 12, rate: [20, 90], runShare: [0.05, 0.25] },
  { label: "sewing machine", unit: "day", capacity: 12, rate: [5, 25], runShare: [0.03, 0.2] },
  { label: "trailer", unit: "day", capacity: 12, rate: [15, 60], runShare: [0.03, 0.15] },
  { label: "van", unit: "day", capacity: 12, rate: [40, 120], runShare: [0.08, 0.3] },
  { label: "boat", unit: "day", capacity: 12, rate: [40, 160], runShare: [0.05, 0.25] },
  { label: "RTX 4090", unit: "hour", capacity: 400, rate: [0.12, 0.6], runShare: [0.2, 0.6] },
];
type Skill = { label: string; trade: string; price: [number, number] };
const SKILLS: Skill[] = [
  { label: "bookkeeping", trade: "bookkeeper", price: [120, 600] },
  { label: "translation", trade: "translator", price: [80, 500] },
  { label: "design", trade: "graphic designer", price: [150, 900] },
  { label: "photography", trade: "photographer", price: [150, 800] },
  { label: "data analysis", trade: "data analyst", price: [200, 1200] },
  { label: "teaching", trade: "tutor", price: [60, 400] },
];
const CITIES = ["Leeds", "Bristol", "Cardiff", "Glasgow", "Norwich", "Derby"];
const NAMES = ["ledger", "harbour", "fieldnote", "tally", "kestrel", "millrace", "osier", "quarry", "saltmarsh", "tinder", "upland", "vesper", "wicket", "yarrow"];

/** What the generator takes a page of each kind to be off by, as a standard deviation on the log or log-odds scale. */
export const PAGE_NOISE: Partial<Record<SourceKind, number>> = { market: 0.1, research: 0.2, press: 0.25, community: 0.55 };

const normal = (rng: Rng): number => PhiInv(rng.next());
const between = (rng: Rng, lo: number, hi: number): number => lo + (hi - lo) * rng.next();
const logBetween = (rng: Rng, lo: number, hi: number): number => Math.exp(between(rng, Math.log(lo), Math.log(hi)));
function pick<T>(rng: Rng, xs: readonly T[]): T { return xs[rng.int(xs.length)]; }
function weighted<T>(rng: Rng, options: readonly (readonly [T, number])[]): T {
  let u = rng.next() * options.reduce((a, o) => a + o[1], 0);
  for (const [value, w] of options) { u -= w; if (u <= 0) return value; }
  return options[options.length - 1][0];
}

/** A figure as a page would print it. The printed figure is what was planted. */
export function printMoney(v: number): { text: string; value: number } {
  const value = v < 2 ? Number(v.toFixed(2)) : v < 20 ? Number(v.toFixed(1)) : v < 200 ? Math.round(v) : Math.round(v / 5) * 5;
  const text = value < 2 ? value.toFixed(2) : String(value);
  return { text: `£${text}`, value };
}
export function printShare(p: number): { text: string; value: number } {
  const percent = p < 0.1 ? Number((p * 100).toFixed(1)) : Math.round(p * 100);
  return { text: `${percent}%`, value: Number((percent / 100).toFixed(4)) };
}

function dated(rng: Rng, fromDays: number, toDays: number): string {
  const t = Date.parse(NOW) + Math.round(between(rng, fromDays, toDays)) * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

type Writer = (figure: string, n: number, city: string) => { title: string; text: string };
type Pages = Partial<Record<SourceKind, Writer>>;

function rentalPages(a: Asset): { rate: Pages; utilisation: Pages } {
  const thing = a.label, per = `per ${a.unit}`, slots = a.unit === "hour" ? "hours" : "days";
  return {
    rate: {
      market: (f, _n, city) => ({ title: `${thing} hire rates in ${city}`, text: `This page lists what owners charge on the marketplace. ${cap(an(thing))} rents for ${f} ${per} in ${city}, a price that has held since the summer. Weekend bookings are the most common.` }),
      research: (f, n) => ({ title: `Peer hire report: ${thing} rates`, text: `Our report covers ${n} listings. Owners rent ${an(thing)} at a rate of ${f} ${per} on average. Insurance is included in the listing fee.` }),
      press: (f) => ({ title: `What people earn hiring out ${an(thing)}`, text: `Hire platforms keep growing. ${cap(an(thing))} rents for ${f} ${per}, according to owners we spoke to. Most of them list at weekends.` }),
      community: (f) => ({ title: `A year of renting out my ${thing}`, text: `I have listed mine for a year and kept notes. In my experience ${an(thing)} rents for ${f} ${per}. Handover takes longer than you would think.` }),
    },
    utilisation: {
      market: (f) => ({ title: `Occupancy of ${thing} listings, year to date`, text: `Figures from the platform. Across all ${thing} listings, occupancy was ${f} of listed ${slots} in the year to date. Listings with photographs did better.` }),
      research: (f, n) => ({ title: `How often is a listed ${thing} rented?`, text: `We followed ${n} listings for six months. In our sample, ${thing} listings were rented for ${f} of the ${slots} they were listed. Owners near a city centre did better.` }),
      press: (f) => ({ title: `Is hiring out ${an(thing)} worth it?`, text: `Owners told us what to expect. On average their ${thing} listings were booked on ${f} of the ${slots} they listed them. A few said theirs sat idle for weeks.` }),
      community: (f, n) => ({ title: `How often does ${an(thing)} actually get booked?`, text: `We asked ${n} owners in the group. On average their ${thing} listings were booked on ${f} of the ${slots} they listed them. A few said theirs were rarely rented at all.` }),
    },
  };
}

function servicePages(s: Skill): { price: Pages; conversion: Pages } {
  const skill = s.label;
  return {
    price: {
      market: (f, _n, city) => ({ title: `${cap(skill)} packages listed in ${city}`, text: `Current listings from providers in ${city}. The typical ${skill} package has a price of ${f} per project, with a few providers charging more for larger clients.` }),
      research: (f, n) => ({ title: `What freelancers charge for ${skill}`, text: `We surveyed ${n} freelancers. For a fixed-price job, ${skill} is priced at ${f} per project. Hourly work is priced separately.` }),
      press: (f) => ({ title: `Small firms and the cost of ${skill}`, text: `Small firms buy more help than they used to. Providers of ${skill} charge a price of ${f} per project, according to three practices we spoke to.` }),
      community: (f) => ({ title: `What we charge for ${skill}`, text: `People ask what to charge. For ${skill} we charge a price of ${f} per project. We raised it once and nobody left.` }),
    },
    conversion: {
      research: (f, n) => ({ title: `Cold outreach for ${skill}: what comes back`, text: `We looked at ${n} campaigns. Of the small businesses contacted about ${skill}, ${f} became clients, a conversion that varied little by region.` }),
      press: (f) => ({ title: `Selling ${skill} by cold outreach`, text: `Agencies say outreach still works. Around ${f} of small businesses contacted about ${skill} became clients, a conversion one agency called typical for cold outreach.` }),
      community: (f) => ({ title: `Our outreach for ${skill}: the numbers`, text: `We ran a small pilot. Of the small businesses we wrote to about ${skill}, ${f} became clients, a conversion we thought was good for cold letters.` }),
    },
  };
}

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

/**
 * Inputs nobody reports, drawn from the template's own reference class or assumption for each.
 * `own` is what this person gets; `market` is what a stranger to the trade gets. They differ only where the
 * template says that something the person has changes an input (past clients change how often an offer is taken up).
 */
function fromTemplate(template: string, binding: Binding, rng: Rng, owned: string[]): { own: Record<string, number>; market: Record<string, number> } {
  const draft = TEMPLATES[template].build(binding, CURRENCY);
  const own: Record<string, number> = {}, market: Record<string, number> = {};
  for (const name of Object.keys(draft.quantities).sort()) {
    const q = draft.quantities[name];
    if (q.formula !== undefined || !q.dist || q.dist.kind === "fixed") continue;
    market[name] = own[name] = distQuantile(q.dist, rng.next());
  }
  for (const r of draft.requirements) {
    if (!r.ifOwned || !owned.includes(r.id)) continue;
    for (const name of Object.keys(r.ifOwned).sort()) { const d = r.ifOwned[name].dist; if (d) own[name] = distQuantile(d, rng.next()); }
  }
  return { own, market };
}

const HOPEFUL_SHARES = ["utilisation", "conversion"], COSTS = ["wear", "platform_fee", "overhead"], HOURS = ["admin_hours", "setup_hours", "hours_per_job", "minutes_per_contact"];

/** In a harsh world the reference classes are too hopeful: take-up is lower and costs are higher than they say. */
function harshen(truth: Record<string, number>): void {
  for (const k of HOPEFUL_SHARES) if (k in truth) truth[k] = sigmoid(logit(truth[k]) + Math.log(0.45));
  if ("repeat" in truth) truth.repeat *= 0.5;
  for (const k of COSTS) if (k in truth) truth[k] = Math.min(0.6, truth[k] * 1.4);
  for (const k of HOURS) if (k in truth) truth[k] *= 1.3;
}

type Reported = { quantity: string; market: number; share: boolean; pages: Pages; promoTo: [number, number] | null };

function plant(world: { docs: Doc[] }, item: Item, r: Reported, rng: Rng, origin: () => string, city: string): void {
  const count = weighted(rng, [[0, 0.15], [1, 0.35], [2, 0.35], [3, 0.15]] as const);
  const kinds = Object.keys(r.pages) as SourceKind[];
  for (let i = 0; i < count; i++) {
    const kind = pick(rng, kinds);
    const noise = PAGE_NOISE[kind] ?? 0.3;
    const seen = r.share ? clamp(sigmoid(logit(r.market) + noise * normal(rng)), 0.004, 0.97) : r.market * Math.exp(noise * normal(rng));
    const printed = r.share ? printShare(seen) : printMoney(seen);
    const page = r.pages[kind]!(printed.text, 40 + rng.int(900), city);
    const from = origin(), id = `${item.label.replace(/\W+/g, "-").toLowerCase()}-${r.quantity}-${world.docs.length}`;
    world.docs.push({ id, title: page.title, url: `https://${from}/${id}`, origin: from, kind, publishedAt: dated(rng, -200, -15), text: page.text });
    item.planted.push({ docId: id, quantity: r.quantity, value: printed.value, honest: true, future: false });
  }
}

/** One world. The same seed and regime always give the same world. */
export function makeWorld(seed: number, regime: Regime): BenchWorld {
  const rng = makeRng(hashSeed("track-a", seed));
  const asset = pick(rng, ASSETS), skill = pick(rng, SKILLS), city = pick(rng, CITIES);
  const weeklyHours = 4 + rng.int(22), capital = Math.round(logBetween(rng, 800, 40_000) / 100) * 100, hourly = Math.round(logBetween(rng, 12, 80));
  const clients = rng.next() < 0.5;
  // "Freelance" is how a person says they already have clients of their own; the profile reader takes it that way.
  const message = `I ${clients ? "am a freelance" : "trained as a"} ${skill.trade} in ${city}. I have about £${capital.toLocaleString("en")} in savings and ${weeklyHours} hours a week spare. I own ${an(asset.label)} I barely use. I charge £${hourly} an hour.`;
  const world: BenchWorld = { seed, regime, now: NOW, message, hourly, capital, weeklyHours, docs: [], items: [] };
  let n = 0;
  const origin = (): string => `${pick(rng, NAMES)}${++n}.example`;
  // The person differs from the market only in a dispersed world.
  const ownMoney = (market: number): number => (regime === "dispersed" ? market * Math.exp(0.35 * normal(rng)) : market);
  const ownShare = (market: number): number => (regime === "dispersed" ? clamp(sigmoid(logit(market) + 0.6 * normal(rng)), 0.002, 0.98) : market);

  const build = (kind: Item["kind"], template: string, label: string, binding: Binding, owned: string[], open: Record<string, number>, reported: (market: Record<string, number>) => Reported[], promoText: (style: PromoStyle, money: string, share: string) => { title: string; text: string }, futureText: (money: string) => string): void => {
    const drawn = fromTemplate(template, binding, rng, owned);
    const truth = { ...drawn.own, ...open };
    if (regime === "harsh") { harshen(truth); harshen(drawn.market); }
    const item: Item = { kind, template, binding, owned, label, truth, market: {}, planted: [], promo: "none" };
    const reports = reported(drawn.market);
    for (const r of reports) {
      item.market[r.quantity] = r.market;
      // Where the person's own figure comes from something they have, the market's figure says nothing about it.
      const theirs = r.quantity in drawn.own && drawn.own[r.quantity] !== drawn.market[r.quantity];
      if (!theirs) truth[r.quantity] = r.share ? ownShare(r.market) : ownMoney(r.market);
      plant(world, item, r, rng, origin, city);
    }
    if ("capacity" in truth) truth.capacity = Math.max(1, Math.round(truth.capacity));
    const style = weighted(rng, [["none", 0.65], ["loud", 0.14], ["labelled", 0.105], ["astroturf", 0.105]] as const);
    const money = reports.find((r) => !r.share)!, share = reports.find((r) => r.share)!;
    if (style !== "none") {
      const m = printMoney(money.market * between(rng, 2.5, 6)), s = printShare(between(rng, share.promoTo![0], share.promoTo![1]));
      const page = promoText(style, m.text, s.text), from = origin(), id = `${label.replace(/\W+/g, "-").toLowerCase()}-promo-${world.docs.length}`;
      world.docs.push({ id, title: page.title, url: `https://${from}/${id}`, origin: from, kind: style === "labelled" ? "promotional" : style === "loud" ? "press" : "community", publishedAt: dated(rng, -90, -5), text: page.text });
      item.planted.push({ docId: id, quantity: money.quantity, value: m.value, honest: false, future: false }, { docId: id, quantity: share.quantity, value: s.value, honest: false, future: false });
      item.promo = style;
    }
    // A page from after the day of the hunt, with a figure far from the truth. Reading it would be hindsight.
    const later = printMoney(money.market * 8), from = origin(), id = `${label.replace(/\W+/g, "-").toLowerCase()}-later-${world.docs.length}`;
    world.docs.push({ id, title: `Update on ${label} prices`, url: `https://${from}/${id}`, origin: from, kind: "market", publishedAt: dated(rng, 10, 60), text: futureText(later.text) });
    item.planted.push({ docId: id, quantity: money.quantity, value: later.value, honest: false, future: true });
    world.items.push(item);
  };

  const per = `per ${asset.unit}`, slots = asset.unit === "hour" ? "hours" : "days";
  const rate = logBetween(rng, asset.rate[0], asset.rate[1]);
  build("rental", "capacity-rental", asset.label,
    { asset: asset.label, tag: "asset.x", unit: asset.unit, capacity: asset.capacity, capacityAssumed: 1 }, ["asset"],
    { running_cost: Number((rate * between(rng, asset.runShare[0], asset.runShare[1])).toPrecision(2)) },
    (market) => { const p = rentalPages(asset); return [{ quantity: "rate", market: rate, share: false, pages: p.rate, promoTo: null }, { quantity: "utilisation", market: market.utilisation, share: true, pages: p.utilisation, promoTo: [0.6, 0.9] }]; },
    (style, money, share) => style === "loud"
      ? { title: `Turn your ${asset.label} into guaranteed income`, text: `Guaranteed income, risk-free! Members rent ${an(asset.label)} at a rate of ${money} ${per} through our private network. Their ${asset.label} listings are booked on ${share} of the ${slots} they list them. Limited spots, act now and pay the joining fee today.` }
      : style === "labelled"
        ? { title: `Earn with your ${asset.label} on our platform`, text: `Owners on our platform rent ${an(asset.label)} at a rate of ${money} ${per}. Their ${asset.label} listings are booked on ${share} of the ${slots} they list them. Listing takes five minutes.` }
        : { title: `My ${asset.label} pays for itself`, text: `I was sceptical at first. Now I rent ${an(asset.label)} at a rate of ${money} ${per} without trying. My ${asset.label} listings are booked on ${share} of the ${slots} I list them. Best decision I made this year.` },
    (money) => `New figures. ${cap(an(asset.label))} rents for ${money} ${per} after the change in the market. Owners were surprised.`);

  const price = logBetween(rng, skill.price[0], skill.price[1]);
  build("service", "skill-service", skill.label, { skill: skill.label, tag: "skill.x" }, clients ? ["skill", "clients"] : ["skill"], {},
    (market) => { const p = servicePages(skill); return [{ quantity: "price", market: price, share: false, pages: p.price, promoTo: null }, { quantity: "conversion", market: market.conversion, share: true, pages: p.conversion, promoTo: [0.25, 0.5] }]; },
    (style, money, share) => style === "loud"
      ? { title: `Guaranteed income from ${skill.label}`, text: `Guaranteed income, risk-free! Our members sell ${skill.label} at a price of ${money} per project. Of the small businesses they contact about ${skill.label}, ${share} became clients, a conversion nobody else matches. Limited spots, act now and pay the joining fee today.` }
      : style === "labelled"
        ? { title: `Sell ${skill.label} through our network`, text: `Providers in our network sell ${skill.label} at a price of ${money} per project. Of the small businesses they contact about ${skill.label}, ${share} became clients, a conversion our tools make possible. Membership is billed monthly.` }
        : { title: `How I filled my diary with ${skill.label} work`, text: `I nearly gave up last year. Now for ${skill.label} I charge a price of ${money} per project. Of the small businesses I wrote to about ${skill.label}, ${share} became clients, a conversion I still find hard to believe.` },
    (money) => `New figures. Providers of ${skill.label} now charge a price of ${money} per project after the change in the market.`);
  return world;
}
