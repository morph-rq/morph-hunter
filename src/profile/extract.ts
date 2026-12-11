// Reading a person's resources out of what they write, without a model.
//
// Precision comes first: a resource is recorded only when the sentence says in the first person that the person
// has it, and every record keeps the words it came from. What this misses, a configured model's extraction role
// or a follow-up question picks up. English only; see docs/LIMITATIONS.md.

import type { Resource, ResourceKind } from "./types.ts";

export type Found = Omit<Resource, "id" | "at">;

const CURRENCIES: [RegExp, string][] = [
  [/\$|\busd\b|\bdollars?\b|\bbucks\b/i, "USD"], [/€|\beur\b|\beuros?\b/i, "EUR"], [/£|\bgbp\b|\bpounds?\b/i, "GBP"],
  [/₸|\bkzt\b|\btenge\b/i, "KZT"], [/₽|\brub\b|\broubles?\b|\brubles?\b/i, "RUB"], [/₹|\binr\b|\brupees?\b/i, "INR"],
  [/\bcad\b/i, "CAD"], [/\baud\b/i, "AUD"], [/\bchf\b/i, "CHF"], [/¥|\bjpy\b|\byen\b/i, "JPY"],
];
const MONEY = /(?:([$€£₸₽₹¥])\s?(\d[\d,. ]*\d|\d)\s?(k|m|thousand|million|grand)?\b|\b(\d[\d,. ]*\d|\d)\s?(k|m|thousand|million|grand)?\s?(usd|eur|gbp|kzt|rub|inr|cad|aud|chf|jpy|dollars?|euros?|pounds?|tenge|roubles?|rubles?|rupees?|yen|bucks)\b)/gi;

export function parseNumber(raw: string, suffix?: string): number {
  let t = raw.replace(/\s/g, "");
  // "12,000" and "1.250,50" and "12.5": the last separator followed by exactly three digits is a thousands mark.
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}([,.]\d{3})+$/.test(t)) t = t.replace(/[,.]/g, "");
  else if (/,\d{1,2}$/.test(t) && !t.includes(".")) t = t.replace(",", ".");
  else t = t.replace(/,/g, "");
  let v = Number(t);
  const s = (suffix ?? "").toLowerCase();
  if (s === "k" || s === "thousand" || s === "grand") v *= 1e3;
  if (s === "m" || s === "million") v *= 1e6;
  return v;
}

export type Money = { value: number; currency: string; index: number; text: string };

export function findMoney(text: string): Money[] {
  const out: Money[] = [];
  for (const m of text.matchAll(MONEY)) {
    const symbol = m[1] ?? m[6] ?? "";
    const value = parseNumber(m[2] ?? m[4], m[3] ?? m[5]);
    const currency = CURRENCIES.find(([re]) => re.test(symbol))?.[1];
    if (!currency || !Number.isFinite(value)) continue;
    out.push({ value, currency, index: m.index, text: m[0] });
  }
  return out;
}

/**
 * A line break ends a sentence: a heading, a list item or a table row is not part of the sentence after it.
 * Text that is wrapped at a fixed width must be unwrapped before it comes here.
 */
export function sentences(text: string): string[] {
  return text.split(/\n+/)
    .flatMap((line) => line.replace(/\s+/g, " ").split(/(?<=[.!?;])\s+(?=[A-Z0-9"'(])/))
    .map((s) => s.trim()).filter(Boolean);
}
const slugify = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The part of a sentence around position `index`, cut at commas and at "and", "but", "while", "so". */
function clauseAt(s: string, index: number, length: number): string {
  const cut = /[,;:]|\s(?:and|but|while|so|though)\s/gi;
  let start = 0, end = s.length;
  for (const m of s.matchAll(cut)) {
    if (m.index + m[0].length <= index) start = m.index + m[0].length;
    else if (m.index >= index + length) { end = m.index; break; }
  }
  return s.slice(start, end);
}

/** Does the text leading up to a thing say it is the writer's own? The nearest owner wins. */
function mine(lead: string): boolean {
  let own = -1, other = -1;
  for (const m of lead.matchAll(/\b(?:i|we)(?:['’]ve)?\s+(?:also\s+|already\s+|still\s+|just\s+)?(?:have|own|got|bought|keep|run|use)\b|\bmy\b|\bour\b/gi)) own = m.index;
  for (const m of lead.matchAll(/\b(?:he|she|they|it|who|friend|brother|sister|neighbou?r|boss|company)\s+(?:has|have|owns?|got|runs?)\b|\b(?:his|her|their)\b|\b(?:need|needs|want|wants|looking for|wish|without|don['’]t have|do not have|no)\b/gi)) other = m.index;
  return own >= 0 && own > other;
}

const FIRST_PERSON = /\b(i|i'm|i’m|i've|i’ve|we|we're|we’re|we've|my|our|me)\b/i;

const SKILLS: [RegExp, string, string][] = [
  [/\b(software (?:engineer|developer)|programmer|developer|coding|programming|full[- ]stack|backend|frontend|web development)\b/i, "skill.software", "software development"],
  [/\b(python|javascript|typescript|rust|golang|java|c\+\+)\b/i, "skill.software", "software development"],
  [/\b(machine learning|deep learning|ml engineer|data scien(?:ce|tist)|fine-?tun\w+)\b/i, "skill.software.ml", "machine learning"],
  [/\b(data analy(?:st|sis|tics)|excel modelling|sql)\b/i, "skill.data", "data analysis"],
  [/\b(graphic design(?:er)?|designer|ui design|ux design|illustrat(?:or|ion))\b/i, "skill.design", "design"],
  [/\b(accountant|accounting|bookkeep(?:er|ing))\b/i, "skill.bookkeeping", "bookkeeping"],
  [/\b(translat(?:or|ion|e))\b/i, "skill.translation", "translation"],
  [/\b(teacher|teach(?:ing)?|tutor(?:ing)?|lecturer)\b/i, "skill.teaching", "teaching"],
  [/\b(writer|copywrit(?:er|ing)|technical writing|journalist|editor)\b/i, "skill.writing", "writing"],
  [/\b(photograph(?:er|y))\b/i, "skill.photography", "photography"],
  [/\b(video edit(?:or|ing)|videograph(?:er|y)|motion graphics)\b/i, "skill.video", "video editing"],
  [/\b(marketing|seo|advertis(?:ing|er)|growth)\b/i, "skill.marketing", "marketing"],
  [/\b(sales(?:man|person)?|account executive|business development)\b/i, "skill.sales", "sales"],
  [/\b(electrician|plumb(?:er|ing)|carpent(?:er|ry)|woodwork(?:er|ing)|weld(?:er|ing)|mechanic)\b/i, "skill.trades", "a trade"],
  [/\b(lawyer|attorney|paralegal|legal counsel)\b/i, "skill.legal", "law"],
  [/\b(nurse|doctor|physician|pharmacist|dentist)\b/i, "skill.medical", "medicine"],
  [/\b(chef|cook(?:ing)?|bak(?:er|ing))\b/i, "skill.cooking", "cooking"],
  [/\b(3d model(?:l)?ing|cad|blender)\b/i, "skill.design.3d", "3D modelling"],
];
const SKILL_CUE = /\b(i am|i'm|i’m|i work|i do|i can|i know|i build|i write|my job|my background|my work|as an?|experience|years|skilled|good at|professional|freelance|trained|degree|by trade|for a living)\b/i;

const ASSETS: [RegExp, string, string][] = [
  [/\b(car|suv|sedan|hatchback)\b/i, "asset.vehicle.car", "car"], [/\b(van|minivan|truck|pickup)\b/i, "asset.vehicle.van", "van"],
  [/\b(camera|dslr|mirrorless)\b/i, "asset.camera", "camera"], [/\bdrone\b/i, "asset.drone", "drone"],
  [/\b3d[- ]printer\b/i, "asset.3d-printer", "3D printer"], [/\blaser cutter\b/i, "asset.laser-cutter", "laser cutter"], [/\bcnc\b/i, "asset.cnc", "CNC machine"],
  [/\b(workshop|garage)\b/i, "asset.space.workshop", "workshop"], [/\b(spare room|guest room)\b/i, "asset.space.room", "spare room"],
  [/\b(apartment|flat|house|condo)\b/i, "asset.property", "property"], [/\b(parking (?:space|spot))\b/i, "asset.space.parking", "parking space"],
  [/\b(storage (?:unit|space)|warehouse)\b/i, "asset.space.storage", "storage space"], [/\b(land|plot|field|acre)s?\b/i, "asset.land", "land"],
  [/\bsewing machine\b/i, "asset.sewing-machine", "sewing machine"], [/\b(boat|kayak)\b/i, "asset.boat", "boat"],
  [/\b(power tools|tool ?set|tools)\b/i, "asset.tools", "tools"], [/\b(trailer)\b/i, "asset.trailer", "trailer"],
  [/\b(studio)\b/i, "asset.space.studio", "studio"],
];
const GPU = /\b(?:(\d+|two|three|four|a pair of)\s*x?\s*)?((?:rtx|gtx|rx|radeon|geforce|nvidia|tesla|quadro|arc)\s?[a-z]?\s?\d{3,4}(?:\s?(?:ti|super|xt))?|[ahlv]\d{2,3}0?\s?gpus?|(?:\d{4})s?\s?(?:gpus?|cards?)|gpus?)\b/i;
const COUNT_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, "a pair of": 2 };

const LANGUAGES = ["english", "spanish", "french", "german", "russian", "kazakh", "chinese", "mandarin", "japanese", "korean", "arabic", "portuguese", "italian", "turkish", "hindi", "polish", "ukrainian", "dutch"];
const PLATFORMS: [RegExp, string][] = [
  [/\byou ?tube\b/i, "youtube"], [/\binstagram\b/i, "instagram"], [/\btik ?tok\b/i, "tiktok"], [/\bnewsletter|substack|mailing list|email list\b/i, "newsletter"],
  [/\btelegram\b/i, "telegram"], [/\btwitter\b|\bon x\b/i, "x"], [/\bblog\b/i, "blog"], [/\bdiscord\b/i, "discord"], [/\blinkedin\b/i, "linkedin"], [/\bpodcast\b/i, "podcast"],
];
const LIMITS: [RegExp, string, string][] = [
  [/\b(debt|loans?|borrow\w*|credit)\b/i, "debt", "no borrowing"], [/\bcrypto\w*|\bbitcoin\b/i, "crypto", "no crypto"],
  [/\b(selling|sales|cold[- ]call\w*|cold outreach)\b/i, "selling", "no sales work"], [/\b(inventory|stock)\b/i, "inventory", "no inventory"],
  [/\b(travel\w*|commut\w*)\b/i, "travel", "no travel"], [/\b(gambl\w*|betting)\b/i, "gambling", "no gambling"],
  [/\b(strangers)\b/i, "strangers-using-property", "no strangers using my things"], [/\b(shipping)\b/i, "shipping", "no shipping"],
];

/**
 * The tag and label a described resource goes under. A thing this file knows by a pattern gets that pattern's tag,
 * so that "a Sony mirrorless" from any reader lands where "camera" does; anything else gets a tag from its words.
 */
export function canonical(kind: ResourceKind, label: string): { tag: string; label: string } {
  const text = label.trim();
  if (kind === "skill") for (const [re, tag, name] of SKILLS) if (re.test(text)) return { tag, label: name };
  if (kind === "asset") for (const [re, tag, name] of ASSETS) if (re.test(text)) return { tag, label: name };
  if (kind === "compute") {
    const gpu = GPU.exec(text);
    if (gpu) { const model = gpu[2].replace(/\s+/g, " ").trim(); return /^gpus?$/i.test(model) ? { tag: "compute.gpu", label: "GPU" } : { tag: `compute.gpu.${slugify(model)}`, label: model.toUpperCase() }; }
  }
  if (kind === "language") for (const l of LANGUAGES) if (new RegExp(`\\b${l}\\b`, "i").test(text)) return { tag: `language.${l}`, label: l[0].toUpperCase() + l.slice(1) };
  if (kind === "audience") for (const [re, name] of PLATFORMS) if (re.test(text)) return { tag: `audience.${name}`, label: text };
  return { tag: `${kind}.${slugify(text).slice(0, 48) || "unnamed"}`, label: text };
}

/** Everything one message states about the person's resources. Each record carries the sentence it came from. */
export function extract(message: string, ref?: string): Found[] {
  const out: Found[] = [];
  const add = (kind: ResourceKind, tag: string, label: string, quote: string, extra: Partial<Found> = {}): void => {
    if (out.some((r) => r.tag === tag)) return;
    out.push({ kind, tag, label, status: "confirmed", source: { kind: "message", ref, quote }, ...extra });
  };
  const infer = (kind: ResourceKind, tag: string, label: string, reason: string, extra: Partial<Found> = {}): void => {
    if (out.some((r) => r.tag === tag)) return;
    out.push({ kind, tag, label, status: "inferred", source: { kind: "inference", ref, reason }, ...extra });
  };

  for (const s of sentences(message)) {
    const first = FIRST_PERSON.test(s);

    // What the person rules out. Checked first so that "no loans" is not read as having a loan.
    const limit = /\b(no|not|never|don['’]t|do not|won['’]t|avoid|without|refuse)\b[^;]*$/i.exec(s);
    const limited = new Set<string>();
    if (limit && first) {
      for (const [re, what, label] of LIMITS) if (re.test(limit[0])) { add("constraint", `constraint.no-${what}`, label, s); limited.add(what); }
    }

    // Money, by what the words around it say it is.
    for (const m of findMoney(s)) {
      const clause = clauseAt(s, m.index, m.text.length).toLowerCase();
      const at = clause.indexOf(m.text.toLowerCase());
      const before = clause.slice(0, Math.max(0, at)), after = clause.slice(Math.max(0, at) + m.text.length);
      const around = before + " " + after;
      const unit = m.currency;
      if (/\b(lose|losing|loss|risk|at stake)\b/.test(around)) add("risk", "risk.affordable-loss", `can afford to lose ${m.text.trim()}`, s, { value: m.value, unit });
      else if (/\b(an hour|per hour|hourly)\b|\/ ?h(?:ou)?r?\b/.test(after) || /\bhourly\b/.test(before)) add("income", "income.hourly", `${m.text.trim()} an hour`, s, { value: m.value, unit });
      else if (/\b(a|per|each|every)\s+(month|mo)\b|\/ ?mo(?:nth)?\b|\bmonthly\b/.test(around) && /\b(earn|make|salary|income|paid|pays?|bring|take home|revenue)\b/.test(around)) add("income", "income.monthly", `${m.text.trim()} a month`, s, { value: m.value, unit });
      else if (/\b(a|per|each|every)\s+(year|yr)\b|\/ ?(?:yr|year)\b|\b(annual|yearly|annually)\b/.test(around) && /\b(earn|make|salary|income|paid|pays?)\b/.test(around)) add("income", "income.monthly", `${m.text.trim()} a year`, s, { value: m.value / 12, unit });
      else if (first && /\b(sav\w+|have|capital|invest\w*|budget|spare|put in|set aside|cash|start with|to work with)\b/.test(around)) add("capital", "capital.liquid", `${m.text.trim()} to deploy`, s, { value: m.value, unit });
    }

    // Time.
    const hours = /\b(\d{1,3})(?:\s?(?:-|–|to)\s?(\d{1,3}))?\s*(?:hours?|hrs?|h)\s*(?:a|per|each|every|\/)\s*(week|wk|day)\b/i.exec(s);
    if (hours && first) {
      const lo = Number(hours[1]), hi = hours[2] ? Number(hours[2]) : lo;
      const perWeek = ((lo + hi) / 2) * (/day/i.test(hours[3]) ? 5 : 1);
      add("time", "time.weekly", `${Math.round(perWeek)} hours a week`, s, { value: perWeek, unit: "hours/week" });
    } else if (first && /\bfull[- ]time\b/i.test(s) && /\b(on this|available|free|can work|to give)\b/i.test(s)) {
      add("time", "time.weekly", "full time", s, { value: 40, unit: "hours/week" });
    }

    if (!first) continue;

    // Compute.
    const gpu = GPU.exec(s);
    if (gpu && mine(s.slice(0, gpu.index))) {
      const count = gpu[1] ? COUNT_WORDS[gpu[1].toLowerCase()] ?? Number(gpu[1]) : 1;
      const model = gpu[2].replace(/\s+/g, " ").trim();
      const named = !/^gpus?$/i.test(model);
      add("compute", named ? `compute.gpu.${slugify(model)}` : "compute.gpu", `${count > 1 ? count + " × " : ""}${named ? model.toUpperCase() : "GPU"}`, s, { value: count || 1, unit: "units" });
    }
    const server = /\b(home ?server|rack server|servers?|mac studio|workstation|homelab)\b/i.exec(s);
    if (server && !gpu && mine(s.slice(0, server.index))) add("compute", "compute.server", "server", s);

    // Things.
    for (const [re, tag, label] of ASSETS) {
      const m = re.exec(s);
      if (m && mine(s.slice(0, m.index))) add("asset", tag, label, s);
    }

    // Skills, only where the sentence says the person has them.
    if (SKILL_CUE.test(s)) {
      for (const [re, tag, label] of SKILLS) {
        const m = re.exec(s);
        if (!m) continue;
        const lead = s.slice(Math.max(0, m.index - 30), m.index);
        if (/\b(need|hire|hiring|looking for|find|want)\s+(an?\s+)?$/i.test(lead) || /\b(not|never)\s+(an?\s+)?$/i.test(lead)) continue;
        if (tag === "skill.sales" && limited.has("selling")) continue;
        add("skill", tag, label, s);
      }
      if (/\bfreelanc\w+|\bconsultant\b|\bagency\b/i.test(s)) infer("network", "network.clients", "past clients", "freelancers and consultants usually have people who have bought from them before");
    }

    // Languages.
    const lang = /\b(speak|fluent in|native|bilingual in)\b([^.;]*)/i.exec(s);
    if (lang) for (const l of LANGUAGES) if (new RegExp(`\\b${l}\\b`, "i").test(lang[2])) add("language", `language.${l}`, l[0].toUpperCase() + l.slice(1), s);

    // Where.
    const PLACE = "([A-Z][\\w'’-]+(?:,? [A-Z][\\w'’-]+){0,2})";
    const place = new RegExp(`\\b(?:live|living|based|located|reside)\\s+in\\s+${PLACE}`).exec(s)
      ?? new RegExp(`\\b(?:I|We)(?:'m|’m|'re|’re| am| are) (?:from|in)\\s+${PLACE}`).exec(s)
      ?? new RegExp(`\\b(?:I|We)(?:'m|’m| am| are| work| run| own)\\s[^.;,]{3,60}?\\s(?:in|from)\\s+${PLACE}(?=[.,;!]|$| and\\b)`).exec(s);
    if (place && !/^(Python|Java|JavaScript|TypeScript|Rust|Excel|English|Spanish|French|German|Russian|January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(place[1])) add("location", `location.${slugify(place[1])}`, place[1].replace(/,\s*$/, ""), s);

    // People who already listen or buy.
    const audience = /\b(\d[\d,.]*)\s?(k|m|thousand|million)?\s+(followers|subscribers|readers|members|listeners|viewers)\b/i.exec(s);
    if (audience) {
      const platform = PLATFORMS.find(([re]) => re.test(s))?.[1] ?? "audience";
      const n = parseNumber(audience[1], audience[2]);
      add("audience", `audience.${platform}`, `${n.toLocaleString("en")} ${audience[3]}${platform === "audience" ? "" : " on " + platform}`, s, { value: n, unit: "people" });
    }
    const clients = /\b(?:(\d[\d,.]*)\s+)?(?:existing |past |regular |repeat |current |loyal )?(clients|customers)\b/i.exec(s);
    if (clients && /\b(i|we)\s+(have|had|serve|work with|built)\b|\bmy\b|\bour\b/i.test(s) && !/\b(no|any|find|get|need)\s+(?:\w+\s)?(clients|customers)\b/i.test(s)) {
      add("network", "network.clients", clients[1] ? `${clients[1]} ${clients[2]}` : `existing ${clients[2]}`, s, clients[1] ? { value: parseNumber(clients[1]), unit: "people" } : {});
    }

    // A business.
    const business = /\b(?:i|we)\s+(?:run|own|operate|have|manage)\s+(?:an?|the|my own)\s+((?:[\w-]+\s){0,3}?(?:shop|store|business|company|agency|cafe|café|restaurant|studio|salon|farm|bakery|practice|clinic|startup|firm))\b/i.exec(s);
    if (business) add("business", `business.${slugify(business[1])}`, business[1], s);
    if (/\b(?:i|we)\s+(?:have|am|are|run|own)\b[^.;]*\b(registered (?:business|company|sole trader|sole proprietor)|llc|ltd|sole proprietor(?:ship)?|individual entrepreneur)\b/i.test(s)) add("eligibility", "eligibility.registered-business", "a registered business", s);

    // Attitude to risk.
    if (/\b(can['’]?t afford to lose|cannot afford to lose|risk[- ]averse|low[- ]risk|conservative|play it safe|safe options?)\b/i.test(s)) add("risk", "risk.low", "prefers low risk", s);
    else if (/\b(high[- ]risk|aggressive|comfortable with risk|don['’]t mind risk|swing for)\b/i.test(s)) add("risk", "risk.high", "comfortable with risk", s);

    // What they want.
    const goal = /\b(?:i|we)\s+(?:want|would like|'d like|’d like|hope|aim|plan|am looking|'m looking|’m looking|need)\s+to\s+([^.;!?]{6,90})/i.exec(s) ?? /\bmy goal is(?: to)?\s+([^.;!?]{6,90})/i.exec(s);
    if (goal) add("goal", `goal.${slugify(goal[1]).slice(0, 40)}`, goal[1].trim(), s);
  }
  return out;
}
