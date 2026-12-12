// The template library: recurring shapes of opportunity, written as functions from a binding to a genome draft.
//
// A template carries structure and scale-free knowledge (rates, shares, hours). It never carries a price: money
// amounts stay open until research, the person or an experiment supplies them, because a template cannot know the
// market or the currency. An opportunity with open amounts cannot be valued, and the report says exactly which.

import type { Genome, GenomeDraft, Quantity, ResearchQuestion } from "./types.ts";
import { finalise } from "./ops.ts";
import type { Dist } from "../econ/dist.ts";

export type Binding = Record<string, string | number>;

export type Template = {
  id: string;
  name: string;
  /** One line on the shape of the opportunity. */
  shape: string;
  build(binding: Binding, currency: string): GenomeDraft;
};

export function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "x";
}

const beta = (a: number, b: number): Dist => ({ kind: "beta", a, b });
const pert = (min: number, mode: number, max: number): Dist => ({ kind: "pert", min, mode, max });
const fixed = (value: number): Dist => ({ kind: "fixed", value });

const str = (b: Binding, k: string): string => {
  const v = b[k];
  if (v === undefined || v === "") throw new Error(`the binding has no "${k}"`);
  return String(v);
};
const num = (b: Binding, k: string, fallback?: number): number => {
  const v = b[k];
  if (v === undefined || v === "") { if (fallback !== undefined) return fallback; throw new Error(`the binding has no "${k}"`); }
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`the binding's "${k}" is not a number`);
  return n;
};

function open(label: string, claim: string, question: ResearchQuestion, extra: Partial<Quantity> = {}): Quantity {
  return { label, basis: "assumption", claim, question, ...extra };
}
/** The unit a label states in so many words, so a share is shown as a percentage and hours as hours. */
/** "a camera", "an RTX 4090": an initialism is said letter by letter, so its first letter's name decides. */
export function an(noun: string): string {
  const first = noun.trim().split(/\s+/)[0] ?? "";
  const spelled = /^[A-Z0-9]{2,5}$/.test(first) && !/[AEIOU]/.test(first);
  const vowel = spelled ? /^[AEFHILMNORSX]/.test(first) : /^[aeiou]/i.test(first);
  return `${vowel ? "an" : "a"} ${noun}`;
}

function unitIn(label: string): { unit?: string } {
  if (/^(share|monthly (fall|rate))\b| as a share of /.test(label)) return { unit: "percent" };
  if (/^(your )?hours\b/.test(label)) return { unit: "hours" };
  if (/^minutes\b/.test(label)) return { unit: "minutes" };
  return {};
}
function ref(label: string, dist: Dist, extra: Partial<Quantity> = {}): Quantity {
  return { label, dist, basis: "reference-class", ...unitIn(label), ...extra };
}
function assumed(label: string, dist: Dist, extra: Partial<Quantity> = {}): Quantity {
  return { label, dist, basis: "assumption", ...unitIn(label), ...extra };
}
function derived(label: string, formula: string, unit?: string): Quantity {
  return { label, formula, basis: "assumption", unit };
}

/** Something the person owns sits idle part of the time; others would pay to use it. */
const capacityRental: Template = {
  id: "capacity-rental",
  name: "Rent out idle capacity",
  shape: "An asset the person already owns is idle part of the time and is rented by the hour or day.",
  build(b, currency) {
    const asset = str(b, "asset"), tag = str(b, "tag"), s = slug(String(b.slug ?? asset));
    const unit = String(b.unit ?? "day"), capacity = num(b, "capacity");
    return {
      title: `Rent out your ${asset}`,
      summary: `Your ${asset} is idle part of the time. Listing it for rent by the ${unit} turns idle ${unit}s into income without buying anything.`,
      mechanism: { kind: "capacity-utilisation", payer: `People who need ${an(asset)} for a short time`, job: "Use of the asset without owning it", valueSource: "The asset is already paid for, so each rented unit costs only its running cost." },
      persistence: [
        { kind: "access", text: `Only people who already own ${an(asset)} can offer it at running cost.`, requirement: "asset" },
        { kind: "attention", text: "A single unit is too small for a rental company to bother with." },
      ],
      quantities: {
        // When the person has not said how much they can offer, the figure is a guess that they can correct.
        capacity: b.capacityAssumed
          ? assumed(`${unit}s a month you can offer`, pert(capacity * 0.4, capacity, capacity * 1.5), { unit: `${unit}s/month`, userKnows: true })
          : { label: `${unit}s a month you can offer`, dist: fixed(capacity), basis: "user", unit: `${unit}s/month`, userKnows: true },
        utilisation: ref("share of offered time that gets rented", beta(2, 6), {
          claim: `rental.${s}.utilisation`, critical: true,
          question: { text: `What share of listed ${asset} time is actually rented?`, terms: [asset, "utilisation", "occupancy", "rented", "booked"], unit: "percent" },
        }),
        rate: open(`rental price per ${unit}`, `rental.${s}.rate`, { text: `What does renting ${an(asset)} cost per ${unit}?`, terms: [asset, "per " + unit, "rent", "rate", "price"], unit: unit === "hour" ? "money-per-hour" : "money-per-unit" }, { critical: true, unit: `${currency}/${unit}` }),
        running_cost: open(`your running cost per rented ${unit}`, `rental.${s}.running_cost`, { text: `What does running ${an(asset)} cost per ${unit} (power, consumables, cleaning)?`, terms: [asset, "running cost", "electricity", "per " + unit], unit: unit === "hour" ? "money-per-hour" : "money-per-unit" }, { userKnows: true, unit: `${currency}/${unit}` }),
        platform_fee: ref("share taken by the listing platform", pert(0.05, 0.15, 0.3)),
        wear: ref("share of revenue lost to wear, damage and disputes", pert(0.01, 0.04, 0.12)),
        setup_hours: assumed("hours to list it and set up handover", pert(2, 5, 12)),
        admin_hours: assumed("hours a month answering and handing over", pert(1, 4, 10)),
        rented: derived(`${unit}s rented a month`, "capacity * utilisation", `${unit}s/month`),
        margin: derived(`what you keep per rented ${unit}`, "rate * (1 - platform_fee - wear) - running_cost", `${currency}/${unit}`),
      },
      cashflow: [
        { name: "rental income", kind: "inflow", category: "revenue", amount: "rented * rate * ramp(t, 1, 3)", every: "month", from: 1 },
        { name: "platform fee", kind: "outflow", category: "fees", amount: "rented * rate * platform_fee * ramp(t, 1, 3)", every: "month", from: 1 },
        { name: "running cost", kind: "outflow", category: "opex", amount: "rented * running_cost * ramp(t, 1, 3)", every: "month", from: 1 },
        { name: "wear and disputes", kind: "outflow", category: "opex", amount: "rented * rate * wear * ramp(t, 1, 3)", every: "month", from: 1 },
      ],
      effort: [
        { name: "listing and setup", hoursPerMonth: "setup_hours", from: 0, to: 0 },
        { name: "handover and messages", hoursPerMonth: "admin_hours", from: 1 },
      ],
      requirements: [{ id: "asset", tag, description: `${an(asset)} you can spare`, critical: true }],
      produces: [`track-record.rental.${s}`],
      enablers: [],
      killConditions: [{ id: "terms", text: `Listing platforms stop accepting ${an(asset)}`, claim: `rental.${s}.listing_banned`, op: "==", value: true, question: { text: `Do rental platforms still accept ${an(asset)}?`, terms: [asset, "banned", "prohibited", "delisted", "no longer accepted"], anyOf: ["rental", "rent", "platform", "marketplace", "listing", "hire"], unit: "boolean" } }],
      stages: [{
        id: "trial", name: "List it and watch a month", description: `List the ${asset}, take the first bookings and see what it really earns.`,
        from: 0, months: 2, passIf: "rented * margin > admin_hours * hourly_value", resolves: ["utilisation", "rate"], reversible: true,
        // One month on offer is `capacity` chances to be booked. The platform states its fee. Damage is too rare to show in a month.
        readings: { utilisation: { kind: "binomial", n: "capacity" }, rate: { kind: "noisy", relSd: 0.1 }, platform_fee: { kind: "noisy", relSd: 0.05 }, admin_hours: { kind: "noisy", relSd: 0.3 } },
      }],
      experiments: [
        { id: "comparables", name: "Collect ten comparable listings", description: `Note the price of ten ${asset} listings like yours.`, measures: "rate", kind: "noisy", relSd: 0.15, cost: 0, days: 1, hours: 1 },
        { id: "two-weeks", name: "List it for two weeks", description: "A real listing for fourteen days shows how often it is booked.", measures: "utilisation", kind: "binomial", n: 14, cost: 0, days: 14, hours: 3 },
      ],
      risks: [
        { kind: "counterparty", text: "A renter damages it or disputes a charge.", tags: ["rental-damage"] },
        { kind: "platform", text: "The listing platform changes its fees or rules.", tags: ["platform-terms"] },
        { kind: "market", text: `More people list ${an(asset)} and prices fall.`, tags: [`price.${s}`] },
      ],
      involves: ["strangers-using-property"],
      horizonMonths: 12, currency, domain: tag.split(".")[0] === "compute" ? "compute" : "assets",
    };
  },
};

/** A skill the person has, sold as a defined job to buyers who need it now and then. */
const skillService: Template = {
  id: "skill-service",
  name: "Sell a skill as a defined service",
  shape: "A skill the person already has is packaged as one clearly priced job and offered to a named kind of buyer.",
  build(b, currency) {
    const skill = str(b, "skill"), tag = str(b, "tag"), buyer = String(b.buyer ?? "small businesses"), s = slug(String(b.slug ?? skill));
    return {
      title: `Offer ${skill} as a fixed-price service`,
      summary: `Package your ${skill} as one clearly priced job for ${buyer}, find buyers by direct outreach and let repeat work build.`,
      mechanism: { kind: "productisation", payer: buyer, job: `Get ${skill} done without hiring`, valueSource: "A defined job at a fixed price is easier to buy than an open-ended engagement." },
      persistence: [
        { kind: "knowledge", text: `Doing ${skill} well takes practice most ${buyer} do not have.`, requirement: "skill" },
        { kind: "trust", text: "Buyers pick someone they have reason to trust; existing contacts shorten that.", requirement: "clients" },
      ],
      quantities: {
        price: open("price per job", `service.${s}.price`, { text: `What do ${buyer} pay for ${skill}, per job?`, terms: [skill, "price", "rate", "per project", "charge"], unit: "money-per-unit" }, { critical: true, unit: currency }),
        hours_per_job: assumed("your hours per job", pert(4, 10, 30), { userKnows: true, unit: "hours" }),
        outreach: { label: "people you contact a month", dist: fixed(60), basis: "choice", unit: "contacts/month" },
        conversion: ref("share of contacts who buy", beta(1.5, 60), {
          claim: `service.${s}.conversion`, critical: true,
          question: { text: `What share of cold contacts become paying clients for ${skill}?`, terms: [skill, "conversion", "reply rate", "cold outreach", "clients"], unit: "percent" },
        }),
        repeat: ref("repeat jobs per first job, over a year", pert(0, 0.6, 2)),
        minutes_per_contact: assumed("minutes per contact", pert(3, 6, 15)),
        overhead: ref("share of revenue spent on tools and payment fees", pert(0.02, 0.06, 0.15)),
        demand: derived("jobs a month that outreach brings once repeat work has built", "outreach * conversion * (1 + repeat)", "jobs/month"),
        room: derived("jobs a month your time allows", "weekly_hours * 4.33 * 0.7 / hours_per_job", "jobs/month"),
        jobs: derived("jobs a month", "min(demand, room)", "jobs/month"),
      },
      cashflow: [
        { name: "jobs", kind: "inflow", category: "revenue", amount: "jobs * price * ramp(t, 1, 5)", every: "month", from: 1 },
        { name: "tools and payment fees", kind: "outflow", category: "opex", amount: "jobs * price * overhead * ramp(t, 1, 5)", every: "month", from: 1 },
      ],
      effort: [
        { name: "defining the offer", hoursPerMonth: "8", from: 0, to: 0 },
        { name: "outreach", hoursPerMonth: "outreach * minutes_per_contact / 60", from: 0 },
        { name: "doing the work", hoursPerMonth: "jobs * hours_per_job * ramp(t, 1, 5)", from: 1 },
      ],
      requirements: [
        { id: "skill", tag, description: `working skill in ${skill}`, critical: true },
        { id: "clients", tag: "network.clients", description: "people who already buy from you or know your work", critical: false,
          ifOwned: { conversion: { dist: beta(4, 40), note: "people who already know your work buy far more often than strangers" } } },
      ],
      produces: ["network.clients", `track-record.${s}`],
      enablers: [],
      killConditions: [],
      stages: [{
        id: "first-clients", name: "Thirty contacts, first jobs", description: "Contact thirty likely buyers with the fixed offer and deliver whatever sells.",
        from: 0, months: 2, passIf: "conversion * (1 + repeat) * (price * (1 - overhead) - hours_per_job * hourly_value) > minutes_per_contact / 60 * hourly_value",
        resolves: ["conversion", "price", "hours_per_job"], reversible: true,
        // By the end of the stage one month's contacts have had time to answer. Repeat business does not show yet.
        readings: { conversion: { kind: "binomial", n: "outreach" }, price: { kind: "noisy", relSd: 0.15 }, minutes_per_contact: { kind: "noisy", relSd: 0.15 }, overhead: { kind: "noisy", relSd: 0.2 } },
      }],
      experiments: [
        { id: "ask-price", name: "Ask five buyers what they pay now", description: `Five short conversations with ${buyer} about what they pay for ${skill} today.`, measures: "price", kind: "noisy", relSd: 0.25, cost: 0, days: 5, hours: 3 },
        { id: "thirty-contacts", name: "Send the offer to thirty prospects", description: "Thirty direct messages with the fixed offer and price.", measures: "conversion", kind: "binomial", n: 30, cost: 0, days: 10, hours: 4 },
      ],
      risks: [
        { kind: "market", text: "Buyers do not see the job as worth the price.", tags: [`demand.${s}`] },
        { kind: "execution", text: "Jobs take longer than planned and the hourly return collapses.", tags: ["own-time"] },
        { kind: "technology", text: "Automation makes the job cheap for buyers to do themselves.", tags: ["automation"] },
      ],
      levers: [{ id: "outreach", label: "contacts a month", quantity: "outreach", options: [20, 60, 150] }],
      involves: ["selling"],
      horizonMonths: 12, currency, domain: "services",
    };
  },
};

/** People already follow the person; a small paid product is offered to them. */
const audienceProduct: Template = {
  id: "audience-product",
  name: "Sell a small product to an existing audience",
  shape: "An audience the person already has is offered a small paid product; the audience is the scarce part.",
  build(b, currency) {
    const audience = str(b, "audience"), tag = str(b, "tag"), size = num(b, "size"), product = String(b.product ?? "a short paid guide"), s = slug(String(b.slug ?? audience));
    return {
      title: `Sell ${product} to your ${audience}`,
      summary: `You already reach ${Math.round(size).toLocaleString("en")} people. Offer them ${product}, pre-sell it before building, and build only if enough say yes.`,
      mechanism: { kind: "productisation", payer: `Your ${audience}`, job: "A shortcut to something they follow you for", valueSource: "Attention is the expensive part and it is already there; the product costs time once and little per sale." },
      persistence: [{ kind: "trust", text: "The audience trusts you, not the product category; nobody else can sell to it this cheaply.", requirement: "audience" }],
      quantities: {
        audience: { label: "people you reach", dist: fixed(size), basis: "user", userKnows: true },
        reach: ref("share who see an offer in a month", beta(3, 12)),
        conversion: ref("share of those who see it who buy", beta(1.5, 80), {
          claim: `product.${s}.conversion`, critical: true,
          question: { text: `What share of an audience buys a small paid product when offered?`, terms: ["audience", "conversion", "followers", "buy", "subscribers"], unit: "percent" },
        }),
        price: open("price", `product.${s}.price`, { text: `What do people pay for ${product}?`, terms: [product, "price", "sells for", "costs"], unit: "money-per-unit" }, { critical: true, unit: currency }),
        fatigue: ref("monthly fall in new buyers as the audience is used up", pert(0.05, 0.15, 0.4)),
        fee: ref("share taken by the store and payment processor", pert(0.03, 0.08, 0.15)),
        refunds: ref("share refunded", beta(2, 40)),
        build_hours: assumed("hours to build the product", pert(15, 40, 120), { userKnows: true }),
        support_hours: assumed("hours a month on questions and updates", pert(1, 3, 8)),
        buyers: derived("buyers in the first month on sale", "audience * reach * conversion", "buyers/month"),
      },
      cashflow: [
        { name: "sales", kind: "inflow", category: "revenue", amount: "buyers * price * (1 - refunds) * decay(t, 2, fatigue)", every: "month", from: 2 },
        { name: "store and payment fees", kind: "outflow", category: "fees", amount: "buyers * price * fee * decay(t, 2, fatigue)", every: "month", from: 2 },
      ],
      effort: [
        { name: "pre-sale page and announcement", hoursPerMonth: "6", from: 0, to: 0 },
        { name: "building it", hoursPerMonth: "build_hours", from: 1, to: 1 },
        { name: "questions and updates", hoursPerMonth: "support_hours", from: 2 },
      ],
      requirements: [{ id: "audience", tag, description: "an audience that reads what you publish", critical: true }],
      produces: ["network.clients", `ip.${s}`],
      enablers: [],
      killConditions: [],
      stages: [{
        id: "pre-sale", name: "Pre-sell before building", description: "Announce it with a pre-order price and count who pays. Refund everyone if too few do.",
        from: 0, months: 1, passIf: "buyers * price * (1 - refunds - fee) / fatigue > (build_hours + 6) * hourly_value", resolves: ["conversion", "reach"], reversible: true,
        // Everyone the announcement reached had one chance to pre-order. Refunds and the fall-off in buyers come later.
        readings: { conversion: { kind: "binomial", n: "audience * reach" }, reach: { kind: "noisy", relSd: 0.1 }, price: { kind: "noisy", relSd: 0.1 }, fee: { kind: "noisy", relSd: 0.05 } },
      }],
      experiments: [
        { id: "pre-order", name: "Offer a pre-order to two hundred followers", description: "Show the offer to two hundred people and count orders.", measures: "conversion", kind: "binomial", n: 200, cost: 0, days: 7, hours: 4 },
      ],
      risks: [
        { kind: "market", text: "The audience likes free material and does not pay.", tags: [`demand.${s}`] },
        { kind: "platform", text: "The platform that carries the audience limits reach or selling.", tags: ["platform-terms"] },
      ],
      involves: ["selling"],
      horizonMonths: 12, currency, domain: "media",
    };
  },
};

/** The same good sells for different prices in two places the person can reach. */
const resaleArbitrage: Template = {
  id: "resale-arbitrage",
  name: "Buy where it is cheap, sell where it is dear",
  shape: "A good has a lasting price gap between two markets the person can reach.",
  build(b, currency) {
    const good = str(b, "good"), buy = str(b, "buyMarket"), sell = str(b, "sellMarket"), s = slug(String(b.slug ?? good));
    const buyClaim = String(b.buyClaim ?? `price.${s}.${slug(buy)}`), sellClaim = String(b.sellClaim ?? `price.${s}.${slug(sell)}`);
    const H = 9;
    // The gap narrows as others find it. A batch is bought only while it is expected to pay for itself and for
    // the person's time at the price it will sell at; once it does not, the person stops.
    const price = (t: string): string => `(buy_price + (sell_price - buy_price) * decay(${t}, 1, closing))`;
    const active = (t: string): string =>
      `if(${price(t)} * sell_through * (1 - fee) * (1 - returns) + buy_price * salvage * (1 - sell_through) - buy_price * (1 + shipping) - minutes_per_unit / 60 * hourly_value > 0, 1, 0)`;
    return {
      title: `Resell ${good}: buy on ${buy}, sell on ${sell}`,
      summary: `${good} sells for less on ${buy} than on ${sell}. Buy a small batch, sell it, and scale only if the gap survives fees, shipping and returns.`,
      mechanism: { kind: "spatial-arbitrage", payer: `Buyers on ${sell}`, job: `Get ${good} where they already shop`, valueSource: "The two markets do not see each other's prices, or moving goods between them is awkward." },
      persistence: [
        { kind: "effort", text: "Sourcing, checking and shipping single items is tedious; larger sellers skip it." },
        { kind: "attention", text: "The volume is too small to attract professional resellers." },
      ],
      quantities: {
        // A posted price is the same for whoever buys, so the range allows for no figure of the person's own.
        buy_price: open(`price on ${buy}`, buyClaim, { text: `What does ${good} cost on ${buy}?`, terms: [good, "price", "cost", "sold", "sell"], must: [buy], unit: "money-per-unit" }, { critical: true, unit: currency, ownSpread: 0 }),
        sell_price: open(`price on ${sell}`, sellClaim, { text: `What does ${good} sell for on ${sell}?`, terms: [good, "price", "sold", "sell"], must: [sell], unit: "money-per-unit" }, { critical: true, unit: currency }),
        units: { label: "units bought a month", dist: fixed(10), basis: "choice", unit: "units/month" },
        sell_through: ref("share sold within the month", beta(6, 3), { claim: `resale.${s}.sell_through`, question: { text: `How quickly does ${good} sell on ${sell}?`, terms: [good, "sell-through", "sold within", "days to sell"], must: [sell], unit: "percent" } }),
        shipping: ref("shipping and handling as a share of the buying price", pert(0.03, 0.08, 0.2)),
        fee: ref(`share taken by ${sell}`, pert(0.05, 0.12, 0.2)),
        returns: ref("share returned or lost", beta(2, 30)),
        closing: ref("monthly rate at which the gap closes", pert(0, 0.06, 0.3)),
        salvage: ref("share of the buying price recovered on stock that does not sell in the month", pert(0.3, 0.6, 0.9)),
        minutes_per_unit: assumed("minutes of work per unit", pert(10, 25, 60)),
        unit_margin: derived("margin per unit bought at today's prices, before your time", "sell_price * sell_through * (1 - fee) * (1 - returns) + buy_price * salvage * (1 - sell_through) - buy_price * (1 + shipping)", currency),
      },
      cashflow: [
        { name: "buying stock", kind: "outflow", category: "working-capital", amount: `units * buy_price * (1 + shipping) * ${active("t + 1")}`, every: "month", from: 0, to: H - 2 },
        { name: "sales", kind: "inflow", category: "revenue", amount: `units * sell_through * (1 - returns) * ${price("t")} * ${active("t")}`, every: "month", from: 1 },
        { name: "clearing unsold stock", kind: "inflow", category: "revenue", amount: `units * (1 - sell_through) * buy_price * salvage * ${active("t")}`, every: "month", from: 1 },
        { name: "marketplace fee", kind: "outflow", category: "fees", amount: `units * sell_through * fee * ${price("t")} * ${active("t")}`, every: "month", from: 1 },
      ],
      effort: [{ name: "sourcing, listing and shipping", hoursPerMonth: `units * minutes_per_unit / 60 * ${active("t + 1")}`, from: 0, to: H - 2 }],
      requirements: [],
      produces: [`track-record.resale.${s}`],
      enablers: [],
      killConditions: [],
      stages: [{
        id: "trial-batch", name: "One small batch", description: "Buy a handful, sell them, and count what is left after every cost.",
        from: 0, months: 2, passIf: "unit_margin > minutes_per_unit / 60 * hourly_value", resolves: ["sell_through", "sell_price", "buy_price"], reversible: true,
        // One batch is `units` chances to sell within the month. Returns are too rare to show in one batch.
        readings: { sell_through: { kind: "binomial", n: "units" }, sell_price: { kind: "noisy", relSd: 0.1 }, buy_price: { kind: "noisy", relSd: 0.05 }, fee: { kind: "noisy", relSd: 0.05 }, shipping: { kind: "noisy", relSd: 0.1 }, minutes_per_unit: { kind: "noisy", relSd: 0.2 } },
      }],
      experiments: [
        { id: "sold-listings", name: "Check ten completed sales", description: `Look up ten completed sales of ${good} on ${sell}.`, measures: "sell_price", kind: "noisy", relSd: 0.1, cost: 0, days: 1, hours: 1 },
        { id: "five-units", name: "Buy and sell five units", description: "A five-unit batch shows the real sell-through and every hidden cost.", measures: "sell_through", kind: "binomial", n: 5, cost: 0, days: 21, hours: 4 },
      ],
      risks: [
        { kind: "liquidity", text: "Stock that does not sell ties up money.", tags: ["inventory"] },
        { kind: "market", text: "Others notice the gap and it closes.", tags: [`price.${s}`] },
        { kind: "fraud", text: "Counterfeit or misdescribed goods on the buying side.", tags: ["counterfeit"] },
      ],
      levers: [{ id: "units", label: "units a month", quantity: "units", options: [5, 10, 30] }],
      involves: ["inventory", "shipping"],
      horizonMonths: H, currency, domain: "trade",
    };
  },
};

/** A new rule obliges a group to do something by a date; the person does it for them. */
const requirementService: Template = {
  id: "requirement-service",
  name: "Serve a new obligation",
  shape: "A rule change obliges a group to do something by a date; a service does it for them.",
  build(b, currency) {
    const rule = str(b, "rule"), who = str(b, "who"), task = str(b, "task"), tag = String(b.tag ?? "skill"), s = slug(String(b.slug ?? rule));
    const signal = String(b.signalClaim ?? `regulation.${s}.in_force`), window = Math.max(1, Math.round(num(b, "windowMonths", 9)));
    return {
      title: `Help ${who} meet ${rule}`,
      summary: `${rule} obliges ${who} to ${task}. Many will leave it late and want it handled. The window is about ${window} months.`,
      mechanism: { kind: "regulatory-change", payer: who, job: `Comply with ${rule} without learning it`, valueSource: "The obligation is new, has a deadline, and falls on people for whom it is a distraction." },
      persistence: [
        { kind: "novelty", text: "The rule is new; established providers have not packaged a service for it yet.", claim: signal },
        { kind: "knowledge", text: `Understanding what ${rule} actually requires takes reading most of ${who} will not do.`, requirement: "skill" },
      ],
      quantities: {
        // How many of them this person can actually put the offer to: no source knows that.
        affected: { label: `how many ${who} you could put the offer to`, basis: "assumption", userKnows: true, critical: true, unit: who },
        price: open("price per client", `regulation.${s}.price`, { text: `What do ${who} pay for help with ${rule}?`, terms: [rule, "price", "fee", "charge", "cost"], unit: "money-per-unit" }, { critical: true, unit: currency }),
        share: ref("share of them you win over the window", beta(1.5, 60), {
          claim: `regulation.${s}.share`, critical: true,
          question: { text: `What share of ${who} take up an offer of help with ${rule}?`, terms: [rule, "took up", "conversion", "became clients", "uptake"], unit: "percent" },
        }),
        hours_per_client: assumed("your hours per client", pert(2, 6, 20), { userKnows: true, unit: "hours" }),
        late: ref("share of the demand that arrives in the last third of the window", pert(0.3, 0.5, 0.8)),
        learn_hours: assumed("hours to learn the rule properly", pert(10, 25, 60)),
        clients: derived("clients over the window", "affected * share", "clients"),
      },
      cashflow: [
        { name: "clients", kind: "inflow", category: "revenue", amount: `clients * price / ${window}`, every: "month", from: 1, to: window },
        { name: "tools and payment fees", kind: "outflow", category: "opex", amount: `clients * price * 0.05 / ${window}`, every: "month", from: 1, to: window },
      ],
      effort: [
        { name: "learning the rule", hoursPerMonth: "learn_hours", from: 0, to: 0 },
        { name: "client work", hoursPerMonth: `clients * hours_per_client / ${window}`, from: 1, to: window },
        { name: "finding clients", hoursPerMonth: "12", from: 0, to: window },
      ],
      requirements: [{ id: "skill", tag, description: `the background to do "${task}" properly`, critical: true }],
      produces: ["network.clients", `track-record.compliance.${s}`],
      enablers: [{ id: "in-force", text: `${rule} is in force or firmly scheduled`, claim: signal, op: "==", value: true, question: { text: `Is ${rule} in force or firmly scheduled?`, terms: [rule, "in force", "takes effect", "mandatory", "applies from", "comes into force"], against: ["delayed", "postponed", "withdrawn", "repealed", "scrapped"], unit: "boolean" } }],
      killConditions: [{ id: "delayed", text: `${rule} is delayed, narrowed or withdrawn`, claim: `regulation.${s}.delayed`, op: "==", value: true, question: { text: `Has ${rule} been delayed, narrowed or withdrawn?`, terms: [rule, "delayed", "postponed", "withdrawn", "repealed", "narrowed", "scrapped"], unit: "boolean" } }],
      stages: [{
        id: "first-five", name: "Five paying clients", description: "Learn the rule, do it for five clients and time the work.",
        from: 0, months: 2, passIf: "price * 0.95 > hours_per_client * hourly_value * 1.2", resolves: ["price", "hours_per_client"], reversible: true,
        readings: { price: { kind: "noisy", relSd: 0.15 } },
      }],
      experiments: [
        { id: "ask-twenty", name: "Ask twenty affected businesses", description: `Ask twenty of ${who} whether they would pay to have it handled.`, measures: "share", kind: "binomial", n: 20, cost: 0, days: 7, hours: 4 },
      ],
      risks: [
        { kind: "regulatory", text: "The rule is delayed or its scope shrinks.", tags: [`regulation.${s}`] },
        { kind: "timing", text: "Demand arrives in a rush at the deadline, when you cannot serve it all.", tags: ["deadline-rush"] },
        { kind: "market", text: "Accountants and software vendors add it to what they already sell.", tags: ["incumbent-bundle"] },
      ],
      timing: { opens: typeof b.opens === "string" ? b.opens : undefined, closes: typeof b.closes === "string" ? b.closes : undefined, note: `Runs until the deadline, about ${window} months.` },
      involves: ["selling", "advice-on-rules"],
      horizonMonths: Math.min(24, window + 1), currency, domain: "compliance",
    };
  },
};

/** Something that used to be expensive to produce became cheap; buyers who were priced out can now be served. */
const costCollapseService: Template = {
  id: "cost-collapse-service",
  name: "Serve buyers a cost collapse lets in",
  shape: "A technology made a formerly expensive job cheap to deliver; buyers who were priced out are served below the old price.",
  build(b, currency) {
    const job = str(b, "job"), buyer = str(b, "buyer"), tech = str(b, "technology"), tag = String(b.tag ?? "skill"), s = slug(String(b.slug ?? job));
    const signal = String(b.signalClaim ?? `technology.${s}.available`);
    return {
      title: `Offer ${job} to ${buyer} at a fraction of the old price`,
      summary: `${tech} has made ${job} far cheaper to deliver. ${buyer} who could not afford it at the old price can be served profitably, until others do the same.`,
      mechanism: { kind: "cost-collapse", payer: buyer, job, valueSource: "Delivery cost fell faster than buyers' idea of what the job is worth." },
      persistence: [
        { kind: "novelty", text: `${tech} is recent; most providers still price the old way.`, claim: signal },
        { kind: "knowledge", text: `Getting reliable results from ${tech} takes skill buyers lack.`, requirement: "skill" },
      ],
      quantities: {
        // What buyers pay today is a fact about the market, not a figure of the person's own.
        old_price: open("what the job used to cost", `technology.${s}.old_price`, { text: `What does ${job} normally cost ${buyer}?`, terms: [job, "price", "cost", "charge", "per"], unit: "money-per-unit" }, { critical: true, unit: currency, ownSpread: 0 }),
        discount: { label: "your price as a share of the old price", dist: fixed(0.5), basis: "choice" },
        delivery: ref("your delivery cost as a share of the old price", pert(0.02, 0.08, 0.25), { claim: `technology.${s}.delivery_share` }),
        outreach: { label: "buyers you contact a month", dist: fixed(60), basis: "choice" },
        conversion: ref("share of contacts who buy", beta(2, 50), { claim: `technology.${s}.conversion`, critical: true, question: { text: `What share of ${buyer} buy ${job} when it is offered much cheaper?`, terms: [job, buyer, "conversion", "uptake", "adoption"], unit: "percent" } }),
        erosion: ref("monthly fall in the price you can charge as others arrive", pert(0.02, 0.07, 0.2)),
        hours_per_job: assumed("your hours per job", pert(1, 3, 10), { userKnows: true, unit: "hours" }),
        minutes_per_contact: assumed("minutes per contact", pert(3, 6, 15)),
        jobs: derived("jobs a month", "min(outreach * conversion, weekly_hours * 4.33 * 0.7 / hours_per_job)", "jobs/month"),
      },
      cashflow: [
        { name: "jobs", kind: "inflow", category: "revenue", amount: "jobs * old_price * discount * decay(t, 1, erosion) * ramp(t, 1, 3)", every: "month", from: 1 },
        { name: "delivery cost", kind: "outflow", category: "opex", amount: "jobs * old_price * delivery * ramp(t, 1, 3)", every: "month", from: 1 },
      ],
      effort: [
        { name: "building the workflow", hoursPerMonth: "20", from: 0, to: 0 },
        { name: "outreach", hoursPerMonth: "outreach * minutes_per_contact / 60", from: 0 },
        { name: "doing the work", hoursPerMonth: "jobs * hours_per_job * ramp(t, 1, 3)", from: 1 },
      ],
      requirements: [{ id: "skill", tag, description: `the skill to get reliable results from ${tech}`, critical: true }],
      produces: ["network.clients", `track-record.${s}`],
      enablers: [{ id: "available", text: `${tech} is available and good enough for ${job}`, claim: signal, op: "==", value: true, question: { text: `Is ${tech} available and good enough for ${job}?`, terms: [tech, "available", "released", "launched", "now handles"], against: ["discontinued", "withdrawn", "unreliable"], unit: "boolean" } }],
      killConditions: [{ id: "commodity", text: `${buyer} can do ${job} themselves in one click`, claim: `technology.${s}.self_serve`, op: "==", value: true, question: { text: `Can ${buyer} already do ${job} themselves for free?`, terms: [job, "built in", "one click", "free tool", "themselves"], unit: "boolean" } }],
      stages: [{
        id: "ten-jobs", name: "Ten paid jobs", description: "Deliver ten paid jobs and measure the real cost and time of each.",
        from: 0, months: 2, passIf: "conversion * (old_price * (discount - delivery) - hours_per_job * hourly_value) > minutes_per_contact / 60 * hourly_value", resolves: ["conversion", "delivery", "hours_per_job"], reversible: true,
        // By the end of the stage one month's contacts have had time to answer.
        readings: { conversion: { kind: "binomial", n: "outreach" }, delivery: { kind: "noisy", relSd: 0.15 }, minutes_per_contact: { kind: "noisy", relSd: 0.15 } },
      }],
      experiments: [
        { id: "forty-offers", name: "Make the offer to forty buyers", description: `Offer ${job} at the new price to forty of ${buyer}.`, measures: "conversion", kind: "binomial", n: 40, cost: 0, days: 10, hours: 5 },
      ],
      risks: [
        { kind: "technology", text: "The tools improve until buyers do it themselves.", tags: ["automation"] },
        { kind: "market", text: "Competitors arrive and the price falls to delivery cost.", tags: [`price.${s}`] },
        { kind: "execution", text: "Quality problems cost more rework than planned.", tags: ["own-time"] },
      ],
      levers: [{ id: "discount", label: "price as a share of the old price", quantity: "discount", options: [0.3, 0.5, 0.7] }],
      involves: ["selling"],
      horizonMonths: 12, currency, domain: "services",
    };
  },
};

export const TEMPLATES: Record<string, Template> = Object.fromEntries(
  [capacityRental, skillService, audienceProduct, resaleArbitrage, requirementService, costCollapseService].map((t) => [t.id, t]),
);

export function instantiate(templateId: string, binding: Binding, currency: string, strategy: string, note?: string): Genome {
  const template = TEMPLATES[templateId];
  if (!template) throw new Error(`there is no template "${templateId}"`);
  const bindings = Object.fromEntries(Object.entries(binding).map(([k, v]) => [k, String(v)]));
  return finalise(template.build(binding, currency), { operator: "template", strategy, template: `${templateId}:${slug(Object.values(bindings).join(" "))}`, parents: [], bindings, note });
}
