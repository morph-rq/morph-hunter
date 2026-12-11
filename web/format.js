// How values are shown. This module formats and never computes economics: every figure it prints was worked out
// by the server. A value that is missing or is not what its field should hold comes out as the empty string, so a
// caller can leave it out: the words "undefined", "NaN" or "null" never reach the screen.
//
// No DOM is touched here. Everything is a pure function of its arguments.

/** The locale used when the page is given none. English, because every sentence on the page is English. */
export const DEFAULT_LOCALE = "en-GB";

/** An English locale the browser prefers, or the default. The page's words are English, so its figures are too. */
export function pickLocale(languages) {
  const list = Array.isArray(languages) ? languages : typeof languages === "string" ? [languages] : [];
  for (const tag of list) {
    if (typeof tag === "string" && /^en(-[A-Za-z0-9]{2,8})*$/.test(tag)) return tag;
  }
  return DEFAULT_LOCALE;
}

export const isNumber = (v) => typeof v === "number" && Number.isFinite(v);

// Characters that draw nothing or change the order of the text around them. They are taken out of everything the
// page shows, because text here can come from pages and files the person has never seen.
//   C0 controls except tab and line feed, DEL and C1 controls, zero-width space, bidirectional embeddings,
//   overrides and isolates, word joiner and invisible operators, the byte order mark, and tag characters.
// Zero-width joiners and the left-to-right and right-to-left marks are kept: Persian, Indic scripts and
// right-to-left text use them, and they cannot reorder anything by themselves.
const HIDDEN_RANGES = [
  [0x00, 0x08], [0x0b, 0x0c], [0x0e, 0x1f], [0x7f, 0x9f], [0x200b, 0x200b], [0x202a, 0x202e], [0x2060, 0x2064],
  [0x2066, 0x2069], [0xfeff, 0xfeff], [0xfff9, 0xfffb], [0xe0000, 0xe007f],
];

function hidden(codePoint) {
  for (const range of HIDDEN_RANGES) if (codePoint >= range[0] && codePoint <= range[1]) return true;
  return false;
}

/** The longest text one field may put on the screen. Longer text is cut and the cut is said. */
export const MAX_TEXT = 6000;

/**
 * A value as text that is safe to read: a string or a finite number, with hidden characters removed and line ends
 * made uniform. Anything else is the empty string. Returns the text, how many characters were removed, and how
 * many were cut from the end.
 */
export function cleanInfo(value, max = MAX_TEXT) {
  let source = "";
  if (typeof value === "string") source = value;
  else if (isNumber(value)) source = String(value);
  if (source === "") return { text: "", removed: 0, cut: 0 };
  let text = "", removed = 0, cut = 0, kept = 0;
  let previousWasReturn = false;
  for (const ch of source) {
    const cp = ch.codePointAt(0);
    if (cp === 0x0d) { previousWasReturn = true; if (kept < max) { text += "\n"; kept++; } else cut++; continue; }
    if (cp === 0x0a && previousWasReturn) { previousWasReturn = false; continue; }
    previousWasReturn = false;
    // A lone surrogate is half a character: it draws as a box at best.
    if (hidden(cp) || (cp >= 0xd800 && cp <= 0xdfff)) { removed++; continue; }
    if (kept < max) { text += ch; kept++; } else cut++;
  }
  return { text, removed, cut };
}

/** A value as safe text, or the empty string. See cleanInfo. */
export function clean(value, max = MAX_TEXT) {
  const info = cleanInfo(value, max);
  return info.cut > 0 ? `${info.text}…` : info.text;
}

/** Round to a number of significant figures, for display. */
export function sig(x, figures = 2) {
  if (!isNumber(x) || x === 0) return x;
  const magnitude = Math.floor(Math.log10(Math.abs(x)));
  const factor = Math.pow(10, figures - 1 - magnitude);
  return Math.round(x * factor) / factor;
}

const MINUS = "−";
const formatters = new Map();

const locales = new Map();

/** The locale as given when the browser accepts it, else the default: a bad tag must not stop a figure being shown. */
export function safeLocale(locale) {
  if (typeof locale !== "string" || locale === "" || locale.length > 40) return DEFAULT_LOCALE;
  let known = locales.get(locale);
  if (known === undefined) {
    try { known = Intl.NumberFormat.supportedLocalesOf([locale]).length > 0 ? locale : DEFAULT_LOCALE; } catch { known = DEFAULT_LOCALE; }
    locales.set(locale, known);
  }
  return known;
}

function numberFormat(locale, options) {
  const tag = safeLocale(locale);
  const key = `${tag}|${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) { f = new Intl.NumberFormat(tag, options); formatters.set(key, f); }
  return f;
}

/** A true minus sign in place of the hyphen, and no "minus zero". */
const signed = (text) => text.replace(/^-/, MINUS);

/** No pence on amounts of a hundred or more: no estimate here is that exact. Below that, to the penny. */
const moneyDigits = (v) => (Math.abs(v) >= 100 ? 0 : 2);

/** A plain number: up to two decimals, grouped. */
export function number(v, locale = DEFAULT_LOCALE, maxDecimals = 2) {
  if (!isNumber(v)) return "";
  const rounded = Number(v.toFixed(maxDecimals));
  return signed(numberFormat(locale, { maximumFractionDigits: maxDecimals }).format(rounded === 0 ? 0 : rounded));
}

/** An amount in the currency the block gives, such as "£1,200". A code that is not a currency is shown as it is. */
export function money(v, currency, locale = DEFAULT_LOCALE) {
  if (!isNumber(v)) return "";
  const digits = moneyDigits(v);
  const rounded = Number(v.toFixed(digits));
  const value = rounded === 0 ? 0 : rounded;
  const code = typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : "";
  if (code) {
    try {
      // Whole amounts carry no decimals; an amount with pence carries both of them, as money is written.
      const decimals = Number.isInteger(value) ? 0 : 2;
      return signed(numberFormat(locale, { style: "currency", currency: code, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value));
    } catch { /* not a currency this browser knows: fall through to the plain figure */ }
  }
  const plain = number(value, locale, digits);
  return code ? `${code} ${plain}` : plain;
}

/** A range of amounts, such as "£100 to £136". */
export function moneyRange(lo, hi, currency, locale = DEFAULT_LOCALE) {
  const a = money(lo, currency, locale), b = money(hi, currency, locale);
  return a && b ? `${a} to ${b}` : "";
}

/** A probability or share held as a fraction, as a whole percentage. */
export function percent(p) {
  if (!isNumber(p)) return "";
  if (p > 0 && p < 0.01) return "under 1%";
  if (p < 1 && p > 0.99) return "over 99%";
  return `${Math.round(p * 100)}%`;
}

/** A share held as a fraction, with one decimal when it has one: for the bounds of a range. */
export function percentFine(p, locale = DEFAULT_LOCALE) {
  if (!isNumber(p)) return "";
  return signed(numberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(p));
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A calendar day ("2027-02-10") or a moment in time, as a date a person reads. */
export function date(value, locale = DEFAULT_LOCALE) {
  if (typeof value !== "string" || value.length > 40) return "";
  const day = DAY.exec(value);
  // A bare day has no time zone: it is formatted as that day wherever the reader is.
  const when = day ? new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]))) : new Date(value);
  if (Number.isNaN(when.getTime())) return "";
  // A day that is not in the calendar ("2026-02-31") would otherwise roll over into another one.
  if (day && (when.getUTCMonth() !== Number(day[2]) - 1 || when.getUTCDate() !== Number(day[3]))) return "";
  try {
    return new Intl.DateTimeFormat(safeLocale(locale), { day: "numeric", month: "short", year: "numeric", ...(day ? { timeZone: "UTC" } : {}) }).format(when);
  } catch { return ""; }
}

/** A moment in time with its hour, in the reader's own time zone unless one is given. */
export function dateTime(value, locale = DEFAULT_LOCALE, timeZone) {
  if (typeof value !== "string" || value.length > 40 || DAY.test(value)) return date(value, locale);
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(safeLocale(locale), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", ...(timeZone ? { timeZone } : {}) }).format(when);
  } catch { return ""; }
}

/** How long something took, such as "1.2 s" or "1 min 5 s". */
export function duration(ms) {
  if (!isNumber(ms) || ms < 0) return "";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** "1 step", "9 steps". */
export function count(n, one, many) {
  if (!isNumber(n)) return "";
  return `${number(n, DEFAULT_LOCALE, 0)} ${n === 1 ? one : many}`;
}

/** A list in a sentence: "a", "a and b", "a, b and c". */
export function sentenceList(items) {
  const parts = (Array.isArray(items) ? items : []).filter((x) => typeof x === "string" && x !== "");
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export const capital = (s) => (typeof s === "string" && s ? s[0].toUpperCase() + s.slice(1) : "");

/** Text that ends a sentence: a full stop is added unless it already ends with one. */
export function sentence(s) {
  const t = typeof s === "string" ? s.trim() : "";
  if (!t) return "";
  return /[.!?…:]["'”’)]?$/.test(t) ? t : `${t}.`;
}

// ---- Units ---------------------------------------------------------------------------------------------------

/** Is this unit a share? The server holds shares as fractions: 0.27, not 27. Same test as the server's. */
export const isShareUnit = (unit) => typeof unit === "string" && /percent|share/i.test(unit);

/** A currency unit such as "GBP", "GBP/day" or "GBP per hour": its code and what it is counted per. */
export function moneyUnit(unit) {
  if (typeof unit !== "string") return null;
  const m = /^([A-Z]{3})(?:\s*\/\s*([A-Za-z][A-Za-z -]{0,30})| per ([A-Za-z][A-Za-z -]{0,30}))?$/.exec(unit.trim());
  return m ? { currency: m[1], per: m[2] ?? m[3] ?? "" } : null;
}

/** A unit in words: "GBP/day" reads "GBP per day". */
export function unitWords(unit) {
  const u = clean(unit, 60).trim();
  if (!u) return "";
  if (isShareUnit(u)) return "percent";
  return u.replace(/\s*\/\s*/g, " per ").replace(/-/g, " ");
}

/** A value with its unit, for showing an answer or a recorded outcome: "£4 per day", "27%", "120 sole traders". */
export function withUnit(value, unit, locale = DEFAULT_LOCALE) {
  if (!isNumber(value)) return "";
  if (isShareUnit(unit)) return percentFine(value, locale);
  const m = moneyUnit(unit);
  if (m) return `${money(value, m.currency, locale)}${m.per ? ` per ${m.per}` : ""}`;
  const words = unitWords(unit);
  return words ? `${number(value, locale)} ${words}` : number(value, locale);
}

/** A range with its unit said once: "£102 to £136 per day", "23.6% to 30.9%". */
export function rangeWithUnit(lo, hi, unit, locale = DEFAULT_LOCALE) {
  if (!isNumber(lo) || !isNumber(hi)) return "";
  if (isShareUnit(unit)) return `${percentFine(lo, locale)} to ${percentFine(hi, locale)}`;
  const m = moneyUnit(unit);
  if (m) return `${moneyRange(sig(lo, 3), sig(hi, 3), m.currency, locale)}${m.per ? ` per ${m.per}` : ""}`;
  const words = unitWords(unit);
  return `${number(sig(lo, 3), locale)} to ${number(sig(hi, 3), locale)}${words ? ` ${words}` : ""}`;
}

/**
 * A figure a person typed, as a number, or null when it is not one. Digits, with commas between thousands and a
 * point for decimals; a currency sign or a percent sign around it is ignored. Nothing is guessed: "4,5" is refused.
 */
export function parseAmount(typed) {
  if (typeof typed !== "string") return null;
  const t = typed.trim().replace(/^[£$€]\s*/, "").replace(/\s*%$/, "");
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^\.\d+$/.test(t)) return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * What to send for a figure typed in answer to something measured in `unit`. A share is typed as a percentage
 * (27 for 27%) and sent as the fraction the server holds (0.27), so that 1 means one percent and never the whole.
 * Returns the number to send, or a sentence saying why the figure cannot be used.
 */
export function typedValue(typed, unit) {
  const n = parseAmount(typed);
  if (n === null) return { error: "Enter a number that is zero or more, with a point for decimals, such as 4.5." };
  if (isShareUnit(unit)) {
    if (n > 100) return { error: "A share is between 0 and 100 percent." };
    return { value: n / 100, typed: n };
  }
  return { value: n, typed: n };
}
