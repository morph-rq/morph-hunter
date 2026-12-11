// Finds marked blocks such as <think>...</think> in text that arrives in pieces. A tag may be cut anywhere between
// two pieces, so the scanner keeps back only the few characters that could still be the start of a tag and hands
// on everything else at once.

export type TagRule = {
  /** The tag's name, as in <name>...</name>. */
  name: string;
  /** True to hand the block's inside on. False to throw it away, which is what the model's reasoning gets. */
  keep: boolean;
};

export type Piece =
  | { type: "text"; text: string }
  /** `closed` is false when the stream ended before the closing tag came. */
  | { type: "block"; name: string; body: string; closed: boolean };

type Tag = { name: string; keep: boolean; open: string; close: string };

/** How many characters at the end of `text` could be the start of `word`, short of the whole word. */
function partial(text: string, word: string): number {
  for (let n = Math.min(text.length, word.length - 1); n > 0; n--) if (text.endsWith(word.slice(0, n))) return n;
  return 0;
}

export class TagScanner {
  private readonly tags: Tag[];
  /** Text not yet decided on. */
  private rest = "";
  /** The block being read, if one is open. */
  private inside: Tag | null = null;
  private body = "";
  // White space at the very start is kept back until real text comes. Around a block it is only what the model put
  // between its reasoning and its answer, and it is dropped. With no block, it is handed on as written.
  private started = false;
  private lead = "";
  private sawBlock = false;

  constructor(rules: TagRule[]) {
    this.tags = rules.map((r) => ({ name: r.name, keep: r.keep, open: `<${r.name}>`, close: `</${r.name}>` }));
  }

  push(text: string): Piece[] {
    this.rest += text;
    const out: Piece[] = [];
    for (;;) {
      if (this.inside) {
        const tag = this.inside;
        const at = this.rest.indexOf(tag.close);
        if (at < 0) {
          const held = partial(this.rest, tag.close);
          if (tag.keep) this.body += this.rest.slice(0, this.rest.length - held);
          this.rest = this.rest.slice(this.rest.length - held);
          return out;
        }
        if (tag.keep) this.body += this.rest.slice(0, at);
        this.rest = this.rest.slice(at + tag.close.length);
        this.block(tag, true, out);
        continue;
      }
      let first: Tag | null = null, at = -1;
      for (const tag of this.tags) {
        const i = this.rest.indexOf(tag.open);
        if (i >= 0 && (at < 0 || i < at)) { first = tag; at = i; }
      }
      if (!first) {
        let held = 0;
        for (const tag of this.tags) held = Math.max(held, partial(this.rest, tag.open));
        this.text(this.rest.slice(0, this.rest.length - held), out);
        this.rest = this.rest.slice(this.rest.length - held);
        return out;
      }
      this.text(this.rest.slice(0, at), out);
      this.rest = this.rest.slice(at + first.open.length);
      this.inside = first;
      this.body = "";
    }
  }

  /** Call once when the stream is over. */
  end(): Piece[] {
    const out: Piece[] = [];
    if (this.inside) {
      const tag = this.inside;
      if (tag.keep) this.body += this.rest;
      this.rest = "";
      this.block(tag, false, out);
    } else {
      // What was kept back was not a tag after all.
      this.text(this.rest, out);
      this.rest = "";
    }
    if (!this.started && !this.sawBlock && this.lead !== "") out.push({ type: "text", text: this.lead });
    this.lead = "";
    return out;
  }

  private block(tag: Tag, closed: boolean, out: Piece[]): void {
    this.inside = null;
    if (!this.started) { this.sawBlock = true; this.lead = ""; }
    if (tag.keep) out.push({ type: "block", name: tag.name, body: this.body, closed });
    this.body = "";
  }

  private text(text: string, out: Piece[]): void {
    if (text === "") return;
    if (this.started) { out.push({ type: "text", text }); return; }
    const real = text.search(/\S/);
    if (real < 0) { if (!this.sawBlock) this.lead += text; return; }
    this.started = true;
    out.push({ type: "text", text: this.sawBlock ? text.slice(real) : this.lead + text });
    this.lead = "";
  }
}
