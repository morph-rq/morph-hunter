// The only way this page makes elements. Text goes in as text nodes and nowhere else: there is no way through
// here to parse markup, and an attribute that could carry script or inline style is refused outright.
//
// The document is always passed in, so every module can be loaded and tested without a browser.

export const SVG_NS = "http://www.w3.org/2000/svg";

let serial = 0;

/** An id made by the page for joining a label to its control. Never made from data. */
export function nextId(prefix) {
  serial += 1;
  return `${prefix}-${serial}`;
}

function refuse(name) {
  const lower = String(name).toLowerCase();
  if (lower === "style" || lower === "srcdoc" || lower.startsWith("on")) throw new Error(`The attribute "${lower}" is not used on this page.`);
}

function setAttributes(node, attrs) {
  if (!attrs) return;
  for (const name of Object.keys(attrs)) {
    const value = attrs[name];
    if (value === null || value === undefined || value === false) continue;
    refuse(name);
    node.setAttribute(name, value === true ? "" : String(value));
  }
}

function appendAll(doc, node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === "") continue;
    if (Array.isArray(child)) { appendAll(doc, node, child); continue; }
    node.appendChild(typeof child === "string" || typeof child === "number" ? doc.createTextNode(String(child)) : child);
  }
}

/**
 * An HTML element. `props` may hold `class`, `id`, `attrs` (a map of attributes) and `on` (a map of listeners).
 * Children are elements, strings (which become text nodes), or arrays of them; empty ones are skipped.
 */
export function el(doc, tag, props, ...children) {
  const node = doc.createElement(tag);
  if (props) {
    if (props.class) node.setAttribute("class", props.class);
    if (props.id) node.setAttribute("id", props.id);
    setAttributes(node, props.attrs);
    if (props.on) for (const type of Object.keys(props.on)) node.addEventListener(type, props.on[type]);
  }
  appendAll(doc, node, children);
  return node;
}

/** An SVG element. Geometry is given as attributes; colour comes from classes in the style sheet. */
export function svg(doc, tag, attrs, ...children) {
  const node = doc.createElementNS(SVG_NS, tag);
  setAttributes(node, attrs);
  appendAll(doc, node, children);
  return node;
}

/** Add children to a node: the same rules as for `el`. */
export function add(doc, node, ...children) {
  appendAll(doc, node, children);
  return node;
}

/** Replace everything inside a node. */
export function fill(doc, node, ...children) {
  while (node.firstChild) node.removeChild(node.firstChild);
  appendAll(doc, node, children);
  return node;
}

/** A button that does one thing. `kind` is "primary", "quiet" or nothing. */
export function button(doc, label, onClick, kind) {
  return el(doc, "button", { class: kind ? `button button-${kind}` : "button", attrs: { type: "button" }, on: { click: onClick } }, label);
}

/** Text that only a screen reader meets. */
export function hiddenText(doc, text) {
  return el(doc, "span", { class: "sr-only" }, text);
}
