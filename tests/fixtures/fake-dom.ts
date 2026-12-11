// A small, honest stand-in for the part of the DOM the page uses, so its logic can run in Node.
//
// It is not a browser: it lays nothing out, applies no style sheet and runs no default actions beyond a click
// reaching its listeners. What it does do is keep an exact record of how every piece of text got into the tree,
// and refuse (and note) every route that would let text become markup, script or inline style.

const NAME = /^[A-Za-z_][A-Za-z0-9_.:-]*$/;
export const HTML_NS = "http://www.w3.org/1999/xhtml";
export const SVG_NS = "http://www.w3.org/2000/svg";

export type Listener = (event: FakeEvent) => void;

export type EventInit = {
  bubbles?: boolean;
  key?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
};

export class FakeEvent {
  type: string;
  bubbles: boolean;
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  target: FakeNode | FakeDocument | null = null;
  currentTarget: FakeNode | FakeDocument | null = null;
  defaultPrevented = false;
  stopped = false;

  constructor(type: string, init: EventInit = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? true;
    this.key = init.key ?? "";
    this.shiftKey = init.shiftKey ?? false;
    this.ctrlKey = init.ctrlKey ?? false;
    this.metaKey = init.metaKey ?? false;
    this.altKey = init.altKey ?? false;
    this.isComposing = init.isComposing ?? false;
  }

  preventDefault(): void { this.defaultPrevented = true; }
  stopPropagation(): void { this.stopped = true; }
}

/** What the page did to build the tree, in order. A test reads this to see where a string ended up. */
export type Trace =
  | { kind: "element"; tag: string; namespace: string }
  | { kind: "attribute"; tag: string; name: string; value: string }
  | { kind: "text"; value: string }
  | { kind: "property"; tag: string; name: string; value: string }
  | { kind: "listener"; tag: string; type: string };

export class FakeNode {
  ownerDocument: FakeDocument;
  parentNode: FakeElement | null = null;
  nodeType = 0;

  constructor(doc: FakeDocument) { this.ownerDocument = doc; }

  get textContent(): string { return ""; }

  get isConnected(): boolean {
    let at: FakeNode | null = this;
    while (at) {
      if (at === this.ownerDocument.documentElement) return true;
      at = at.parentNode;
    }
    return false;
  }
}

export class FakeText extends FakeNode {
  data: string;

  constructor(doc: FakeDocument, data: string) {
    super(doc);
    this.nodeType = 3;
    this.data = data;
  }

  override get textContent(): string { return this.data; }
}

class FakeClassList {
  #owner: FakeElement;
  constructor(owner: FakeElement) { this.#owner = owner; }

  #read(): string[] { return (this.#owner.getAttribute("class") ?? "").split(/\s+/).filter((c) => c !== ""); }
  #write(list: string[]): void { this.#owner.setAttribute("class", list.join(" ")); }

  contains(name: string): boolean { return this.#read().includes(name); }
  add(...names: string[]): void {
    const list = this.#read();
    for (const name of names) {
      if (name === "" || /\s/.test(name)) throw new Error(`A class name cannot be empty or hold a space: "${name}".`);
      if (!list.includes(name)) list.push(name);
    }
    this.#write(list);
  }
  remove(...names: string[]): void { this.#write(this.#read().filter((c) => !names.includes(c))); }
  toggle(name: string, force?: boolean): boolean {
    const on = force ?? !this.contains(name);
    if (on) this.add(name); else this.remove(name);
    return on;
  }
}

class FakeStyle {
  #owner: FakeElement;
  #values = new Map<string, string>();
  constructor(owner: FakeElement) { this.#owner = owner; }

  setProperty(name: string, value: string): void {
    if (!/^(--)?[A-Za-z][A-Za-z0-9-]*$/.test(String(name))) throw new Error(`Not a style property: "${name}".`);
    this.#values.set(String(name), String(value));
    this.#owner.ownerDocument.records.push({ kind: "property", tag: this.#owner.tagName, name: `style.${name}`, value: String(value) });
  }
  getPropertyValue(name: string): string { return this.#values.get(name) ?? ""; }
  removeProperty(name: string): void { this.#values.delete(name); }
  entries(): [string, string][] { return [...this.#values.entries()]; }
}

const BOOLEAN_PROPS: [prop: string, attribute: string][] = [["hidden", "hidden"], ["disabled", "disabled"], ["open", "open"], ["readOnly", "readonly"], ["inert", "inert"]];

export class FakeElement extends FakeNode {
  tagName: string;
  localName: string;
  namespaceURI: string;
  childNodes: FakeNode[] = [];
  classList: FakeClassList;
  style: FakeStyle;
  focused = 0;
  scrolled = 0;
  #attributes = new Map<string, string>();
  #listeners = new Map<string, Listener[]>();
  #value: string | null = null;

  declare hidden: boolean;
  declare disabled: boolean;
  declare open: boolean;
  declare readOnly: boolean;
  declare inert: boolean;

  constructor(doc: FakeDocument, tag: string, namespace: string) {
    super(doc);
    this.nodeType = 1;
    this.localName = namespace === HTML_NS ? tag.toLowerCase() : tag;
    this.tagName = namespace === HTML_NS ? tag.toUpperCase() : tag;
    this.namespaceURI = namespace;
    this.classList = new FakeClassList(this);
    this.style = new FakeStyle(this);
  }

  // ---- Attributes ------------------------------------------------------------------------------------------------

  setAttribute(name: string, value: string): void {
    const key = String(name);
    if (!NAME.test(key)) throw this.ownerDocument.refuse(`"${key}" is not a name an attribute can have.`);
    const lower = key.toLowerCase();
    if (lower === "style") throw this.ownerDocument.refuse("A style attribute was set: the policy allows no inline style.");
    if (lower === "srcdoc") throw this.ownerDocument.refuse("A srcdoc attribute was set.");
    if (lower.startsWith("on")) throw this.ownerDocument.refuse(`An inline event handler was set: ${lower}.`);
    const stored = this.namespaceURI === HTML_NS ? lower : key;
    this.#attributes.set(stored, String(value));
    this.ownerDocument.records.push({ kind: "attribute", tag: this.tagName, name: stored, value: String(value) });
  }
  getAttribute(name: string): string | null {
    const key = this.namespaceURI === HTML_NS ? String(name).toLowerCase() : String(name);
    return this.#attributes.has(key) ? this.#attributes.get(key)! : null;
  }
  hasAttribute(name: string): boolean { return this.getAttribute(name) !== null; }
  removeAttribute(name: string): void { this.#attributes.delete(this.namespaceURI === HTML_NS ? String(name).toLowerCase() : String(name)); }
  attributeNames(): string[] { return [...this.#attributes.keys()]; }

  get id(): string { return this.getAttribute("id") ?? ""; }
  set id(value: string) { this.setAttribute("id", value); }
  get className(): string { return this.getAttribute("class") ?? ""; }
  set className(value: string) { this.setAttribute("class", value); }

  /** What a field holds. Like a real field, it starts from the value attribute and then lives apart from it. */
  get value(): string { return this.#value ?? this.getAttribute("value") ?? ""; }
  set value(text: string) {
    this.#value = String(text);
    this.ownerDocument.records.push({ kind: "property", tag: this.tagName, name: "value", value: String(text) });
  }

  // ---- Markup is never parsed ---------------------------------------------------------------------------------------

  get innerHTML(): string { throw this.ownerDocument.refuse("innerHTML was read."); }
  set innerHTML(_value: string) { throw this.ownerDocument.refuse("innerHTML was set."); }
  get outerHTML(): string { throw this.ownerDocument.refuse("outerHTML was read."); }
  set outerHTML(_value: string) { throw this.ownerDocument.refuse("outerHTML was set."); }
  insertAdjacentHTML(): void { throw this.ownerDocument.refuse("insertAdjacentHTML was called."); }

  // ---- Tree ---------------------------------------------------------------------------------------------------------

  get children(): FakeElement[] { return this.childNodes.filter((n): n is FakeElement => n instanceof FakeElement); }
  get firstChild(): FakeNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): FakeNode | null { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get parentElement(): FakeElement | null { return this.parentNode; }

  #adopt(node: FakeNode): void {
    if (!(node instanceof FakeNode)) throw new TypeError("Only a node can be put in the tree.");
    if (node instanceof FakeElement && node.contains(this)) throw new Error("A node cannot be put inside itself.");
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
  }

  appendChild<T extends FakeNode>(node: T): T {
    this.#adopt(node);
    this.childNodes.push(node);
    return node;
  }
  insertBefore<T extends FakeNode>(node: T, before: FakeNode | null): T {
    if (before === null) return this.appendChild(node);
    if (before.parentNode !== this) throw new Error("The node to insert before is not a child of this node.");
    this.#adopt(node);
    this.childNodes.splice(this.childNodes.indexOf(before), 0, node);
    return node;
  }
  removeChild<T extends FakeNode>(node: T): T {
    const at = this.childNodes.indexOf(node);
    if (at < 0) throw new Error("The node to remove is not a child of this node.");
    this.childNodes.splice(at, 1);
    node.parentNode = null;
    if (node instanceof FakeElement && this.ownerDocument.activeElement && node.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    return node;
  }
  replaceChild<T extends FakeNode>(node: FakeNode, old: T): T {
    if (old.parentNode !== this) throw new Error("The node to replace is not a child of this node.");
    if (node === old) return old;
    this.insertBefore(node, old);
    this.removeChild(old);
    return old;
  }
  remove(): void { if (this.parentNode) this.parentNode.removeChild(this); }
  contains(other: FakeNode | null): boolean {
    let at: FakeNode | null = other;
    while (at) {
      if (at === this) return true;
      at = at.parentNode;
    }
    return false;
  }

  override get textContent(): string { return this.childNodes.map((n) => n.textContent).join(""); }
  override set textContent(text: string) {
    for (const child of [...this.childNodes]) this.removeChild(child);
    if (text !== "" && text !== null && text !== undefined) this.appendChild(this.ownerDocument.createTextNode(String(text)));
  }

  // ---- Events and focus ----------------------------------------------------------------------------------------------

  addEventListener(type: string, listener: Listener): void {
    if (typeof listener !== "function") throw this.ownerDocument.refuse(`A listener for "${type}" was not a function.`);
    const list = this.#listeners.get(type) ?? [];
    if (!list.includes(listener)) list.push(listener);
    this.#listeners.set(type, list);
    this.ownerDocument.records.push({ kind: "listener", tag: this.tagName, type });
  }
  removeEventListener(type: string, listener: Listener): void {
    this.#listeners.set(type, (this.#listeners.get(type) ?? []).filter((l) => l !== listener));
  }
  listens(type: string): boolean { return (this.#listeners.get(type) ?? []).length > 0; }

  /** Runs this element's own listeners. Used by the walk up the tree in `dispatchEvent`. */
  handle(event: FakeEvent): void {
    event.currentTarget = this;
    for (const listener of [...(this.#listeners.get(event.type) ?? [])]) listener(event);
  }

  dispatchEvent(event: FakeEvent): boolean {
    event.target = this;
    let at: FakeElement | null = this;
    while (at) {
      at.handle(event);
      if (event.stopped || !event.bubbles) return !event.defaultPrevented;
      at = at.parentNode;
    }
    if (this.isConnected) this.ownerDocument.handle(event);
    return !event.defaultPrevented;
  }

  /** As a browser does: a disabled control swallows the click. */
  click(): void {
    if (this.disabled) return;
    this.dispatchEvent(new FakeEvent("click"));
  }
  focus(): void {
    this.focused += 1;
    if (this.isConnected && !this.disabled && !this.hidden) this.ownerDocument.activeElement = this;
  }
  blur(): void { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  scrollIntoView(): void { this.scrolled += 1; }
}

for (const [prop, attribute] of BOOLEAN_PROPS) {
  Object.defineProperty(FakeElement.prototype, prop, {
    configurable: true,
    get(this: FakeElement): boolean { return this.hasAttribute(attribute); },
    set(this: FakeElement, on: boolean) { if (on) this.setAttribute(attribute, ""); else this.removeAttribute(attribute); },
  });
}

export class FakeDocument {
  records: Trace[] = [];
  /** Every forbidden thing the page tried. Each one also throws, but a caller may catch that, so they are kept. */
  violations: string[] = [];
  documentElement: FakeElement;
  head: FakeElement;
  body: FakeElement;
  activeElement: FakeElement | null;
  readyState = "complete";
  #listeners = new Map<string, Listener[]>();

  constructor() {
    this.documentElement = new FakeElement(this, "html", HTML_NS);
    this.head = new FakeElement(this, "head", HTML_NS);
    this.body = new FakeElement(this, "body", HTML_NS);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }

  refuse(what: string): Error {
    this.violations.push(what);
    return new Error(`The page did something it must never do. ${what}`);
  }

  createElement(tag: string): FakeElement {
    if (typeof tag !== "string" || !NAME.test(tag)) throw this.refuse(`"${String(tag)}" is not a name an element can have.`);
    const node = new FakeElement(this, tag, HTML_NS);
    this.records.push({ kind: "element", tag: node.tagName, namespace: HTML_NS });
    return node;
  }
  createElementNS(namespace: string, tag: string): FakeElement {
    if (typeof tag !== "string" || !NAME.test(tag)) throw this.refuse(`"${String(tag)}" is not a name an element can have.`);
    if (namespace !== HTML_NS && namespace !== SVG_NS) throw this.refuse(`An element was made in an unknown namespace: ${String(namespace)}.`);
    const node = new FakeElement(this, tag, namespace);
    this.records.push({ kind: "element", tag: node.tagName, namespace });
    return node;
  }
  createTextNode(data: string): FakeText {
    this.records.push({ kind: "text", value: String(data) });
    return new FakeText(this, String(data));
  }

  write(): void { throw this.refuse("document.write was called."); }
  writeln(): void { throw this.refuse("document.writeln was called."); }

  getElementById(id: string): FakeElement | null {
    return all(this.documentElement).find((e) => e.getAttribute("id") === id) ?? null;
  }

  addEventListener(type: string, listener: Listener): void {
    const list = this.#listeners.get(type) ?? [];
    if (!list.includes(listener)) list.push(listener);
    this.#listeners.set(type, list);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.#listeners.set(type, (this.#listeners.get(type) ?? []).filter((l) => l !== listener));
  }
  handle(event: FakeEvent): void {
    event.currentTarget = this;
    for (const listener of [...(this.#listeners.get(event.type) ?? [])]) listener(event);
  }
  /** A key pressed with nothing particular in focus: it reaches the document's own listeners. */
  dispatchEvent(event: FakeEvent): boolean {
    const target = this.activeElement ?? this.body;
    return target.dispatchEvent(event);
  }
}

// ---- Reading the tree ---------------------------------------------------------------------------------------------

/** The element and everything under it, in document order. */
export function all(root: FakeElement): FakeElement[] {
  const out: FakeElement[] = [root];
  for (const child of root.children) out.push(...all(child));
  return out;
}

/** True when nothing on the way up to the root is hidden, so a person would meet it. */
export function shown(node: FakeElement, root?: FakeElement): boolean {
  let at: FakeElement | null = node;
  while (at) {
    if (at.hidden) return false;
    if (at === root) return true;
    const parent: FakeElement | null = at.parentNode;
    if (parent && parent.localName === "details" && !parent.open && at.localName !== "summary") return false;
    at = parent;
  }
  return true;
}

export const byTag = (root: FakeElement, tag: string): FakeElement[] => all(root).filter((e) => e.localName === tag);
export const byClass = (root: FakeElement, name: string): FakeElement[] => all(root).filter((e) => e.classList.contains(name));

/** Buttons a person could press now: in the tree, not hidden, not inside a closed disclosure. */
export function buttons(root: FakeElement): FakeElement[] {
  return byTag(root, "button").filter((b) => shown(b, root));
}

/** The one visible button with exactly this label, or null. Fails loudly when there are two: a test should say which. */
export function button(root: FakeElement, label: string): FakeElement | null {
  const found = buttons(root).filter((b) => b.textContent.trim() === label);
  if (found.length > 1) throw new Error(`There are ${found.length} buttons labelled "${label}".`);
  return found[0] ?? null;
}

/** All the text a person could read, with breaks between elements so words do not run together. */
export function text(node: FakeNode): string {
  if (node instanceof FakeText) return node.data;
  if (!(node instanceof FakeElement)) return "";
  return node.childNodes.map((n) => text(n)).join(" ").replace(/\s+/g, " ").trim();
}

/** Text and attribute values together: everything the page put anywhere a person or a reader could meet it. */
export function everything(root: FakeElement): string {
  const parts: string[] = [];
  for (const node of all(root)) {
    for (const name of node.attributeNames()) parts.push(`${name}=${node.getAttribute(name)}`);
    for (const child of node.childNodes) if (child instanceof FakeText) parts.push(child.data);
    if (node.value !== "") parts.push(node.value);
  }
  return parts.join("\n");
}

/** A plain outline of the tree, for a failure message. */
export function outline(node: FakeNode, depth = 0): string {
  const pad = "  ".repeat(depth);
  if (node instanceof FakeText) return `${pad}"${node.data.length > 80 ? `${node.data.slice(0, 80)}…` : node.data}"\n`;
  if (!(node instanceof FakeElement)) return "";
  const attrs = node.attributeNames().map((n) => ` ${n}="${node.getAttribute(n)}"`).join("");
  return `${pad}<${node.localName}${attrs}>\n${node.childNodes.map((n) => outline(n, depth + 1)).join("")}`;
}
