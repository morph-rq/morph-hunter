// Server-sent events, read from bytes that may be cut anywhere: in the middle of a line, between the two characters
// of a line ending, or inside one character that takes several bytes. A model server streams its answer this way.
//
// The rules followed are the ones every such server keeps: a line "field: value", a line that starts with ":" is a
// comment, several "data" lines of one event are joined with a line break, and an empty line ends the event.

export type SseEvent = {
  /** The event's name, or "message" when the server gave none. */
  event: string;
  data: string;
};

const LF = 10, CR = 13;

export class SseParser {
  // A streaming decoder keeps the first bytes of a character until the rest of it arrives.
  private readonly decoder = new TextDecoder("utf-8");
  /** Text after the last whole line. */
  private rest = "";
  private event = "";
  private data: string[] = [];

  /** The events that these bytes complete. */
  push(bytes: Uint8Array): SseEvent[] {
    return this.take(this.decoder.decode(bytes, { stream: true }), false);
  }

  /** Call once when the stream is over. An event the server did not close with an empty line still counts. */
  end(): SseEvent[] {
    return this.take(this.decoder.decode(), true);
  }

  private take(text: string, last: boolean): SseEvent[] {
    const all = this.rest + text;
    const out: SseEvent[] = [];
    let from = 0;
    for (let i = 0; i < all.length; i++) {
      const c = all.charCodeAt(i);
      if (c !== LF && c !== CR) continue;
      let next = i + 1;
      if (c === CR) {
        // A line feed may follow in the next piece. Until it is known, the line is not closed.
        if (next === all.length && !last) break;
        if (all.charCodeAt(next) === LF) next++;
      }
      this.line(all.slice(from, i), out);
      from = next;
      i = next - 1;
    }
    this.rest = all.slice(from);
    if (last) {
      if (this.rest !== "") this.line(this.rest, out);
      this.rest = "";
      this.close(out);
    }
    return out;
  }

  private line(line: string, out: SseEvent[]): void {
    if (line === "") { this.close(out); return; }
    if (line.startsWith(":")) return;
    const colon = line.indexOf(":");
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") this.data.push(value);
    else if (field === "event") this.event = value;
    // "id" and "retry" are for a browser that reconnects by itself. Nothing here does.
  }

  private close(out: SseEvent[]): void {
    if (this.data.length > 0) out.push({ event: this.event || "message", data: this.data.join("\n") });
    this.event = "";
    this.data = [];
  }
}
