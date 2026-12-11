// A reader for a server-sent event stream that arrives through fetch, a piece at a time.
//
// It follows the event stream format: lines end with LF, CR or CRLF; "event:" names the event; "data:" lines are
// joined with a line feed; a line that starts with a colon is a comment; an empty line sends the event. One
// difference, on purpose: when the stream ends, an event that has data but no empty line after it is still sent,
// so the last thing the server said is not lost if the connection closes right behind it.
//
// Pieces may be cut anywhere: in the middle of a line, between a CR and its LF, or inside one character.

export function createSseParser(onEvent) {
  let decoder = null;
  let buffer = "";
  let eventName = "";
  let data = [];
  let started = false;

  function dispatch() {
    if (data.length === 0) { eventName = ""; return; }
    const event = { event: eventName || "message", data: data.join("\n") };
    eventName = "";
    data = [];
    onEvent(event);
  }

  function line(text) {
    if (text === "") { dispatch(); return; }
    if (text.charCodeAt(0) === 58) return; // a comment
    const colon = text.indexOf(":");
    const field = colon === -1 ? text : text.slice(0, colon);
    let value = colon === -1 ? "" : text.slice(colon + 1);
    if (value.charCodeAt(0) === 32) value = value.slice(1);
    if (field === "event") eventName = value;
    else if (field === "data") data.push(value);
    // "id" and "retry" mean nothing to a stream that is read once.
  }

  function feed(text) {
    if (!started && text.length > 0) {
      started = true;
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    }
    buffer += text;
    let start = 0;
    const length = buffer.length;
    for (let i = 0; i < length; i++) {
      const c = buffer.charCodeAt(i);
      if (c === 10) { line(buffer.slice(start, i)); start = i + 1; }
      else if (c === 13) {
        // A CR at the very end may be the first half of a CRLF: wait for what follows.
        if (i + 1 === length) break;
        line(buffer.slice(start, i));
        if (buffer.charCodeAt(i + 1) === 10) i++;
        start = i + 1;
      }
    }
    buffer = buffer.slice(start);
  }

  return {
    /** Take the next piece: bytes as they came off the network, or text. */
    push(chunk) {
      if (typeof chunk === "string") { feed(chunk); return; }
      if (!decoder) decoder = new TextDecoder("utf-8");
      feed(decoder.decode(chunk, { stream: true }));
    },
    /** The stream is over. Whatever is still held is read, and a last event with data is sent. */
    end() {
      if (decoder) { feed(decoder.decode()); decoder = null; }
      if (buffer !== "") {
        const rest = buffer.charCodeAt(buffer.length - 1) === 13 ? buffer.slice(0, -1) : buffer;
        buffer = "";
        line(rest);
        // A final CR that ended an empty line has already been read as that empty line.
      }
      dispatch();
    },
  };
}

/** Every event in a whole stream held as text or bytes. For tests and for browsers that cannot read a body in pieces. */
export function parseSse(whole) {
  const events = [];
  const parser = createSseParser((e) => events.push(e));
  parser.push(whole);
  parser.end();
  return events;
}
