// Text that came from another program, made safe to show. A connected server chooses its own names, descriptions,
// answers and error output, so all of it may carry characters that draw nothing, change the reading order, or drive
// a terminal. The sets are built from code points, so this file holds no such character itself.

type Range = readonly [number, number];

/** Characters that draw nothing or reorder what is read: zero-width, direction marks and overrides, tags. */
const HIDDEN: Range[] = [
  [0x00ad, 0x00ad], [0x061c, 0x061c], [0x180e, 0x180e], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2064],
  [0x2066, 0x2069], [0xfeff, 0xfeff], [0xe0000, 0xe007f],
];
/** Control characters other than tab and line feed. The escape character that starts a terminal sequence is one. */
const CONTROL: Range[] = [[0x00, 0x08], [0x0b, 0x1f], [0x7f, 0x9f]];

const set = (ranges: Range[]): string => ranges.map(([a, b]) => `\\u{${a.toString(16)}}-\\u{${b.toString(16)}}`).join("");
const HIDDEN_ANY = new RegExp(`[${set(HIDDEN)}]`, "gu");
const CONTROL_ANY = new RegExp(`[${set(CONTROL)}]`, "gu");
const UNSEEN_ANY = new RegExp(`[${set(HIDDEN)}${set(CONTROL)}]`, "gu");

export const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)} [cut: ${text.length - max} more characters]` : text);

/** Outside text on one line: hidden and control characters out, every run of white space one space. */
export function cleanLine(text: string): string {
  return text.replace(HIDDEN_ANY, "").replace(CONTROL_ANY, " ").replace(/\s+/g, " ").trim();
}

/** Outside text of several lines: hidden and control characters out, line breaks kept. */
export function cleanText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(HIDDEN_ANY, "").replace(CONTROL_ANY, "").replace(/[ \t]+\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
}

/**
 * Text for a person to approve, with nothing in it they cannot see. A character that draws nothing, or that would
 * drive a terminal, is written out as its code, so what is shown is what would be sent. Tabs and line breaks stay.
 */
export function visible(text: string): string {
  return text.replace(UNSEEN_ANY, (c) => `\\u{${c.codePointAt(0)!.toString(16)}}`);
}
