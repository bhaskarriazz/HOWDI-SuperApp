// Test-only minimal DOM so react-dom/client can mount real components in plain Node (no jsdom, no browser, no new
// dependency). It is a node tree with attributes, text and a listener registry — exactly the surface React DOM's host config
// touches — plus a mutation counter so a test can prove what the committed tree held at any moment. Not a browser.
const ELEMENT = 1, TEXT = 3, COMMENT = 8, DOCUMENT = 9;
const HTML_NS = 'http://www.w3.org/1999/xhtml';

class MiniNode {
  constructor(doc, nodeType, nodeName) {
    this.ownerDocument = doc; this.nodeType = nodeType; this.nodeName = nodeName;
    this.parentNode = null; this.childNodes = []; this._listeners = [];
  }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() { const s = this.parentNode ? this.parentNode.childNodes : []; return s[s.indexOf(this) + 1] || null; }
  get previousSibling() { const s = this.parentNode ? this.parentNode.childNodes : []; const i = s.indexOf(this); return i > 0 ? s[i - 1] : null; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === ELEMENT ? this.parentNode : null; }
  get isConnected() { return this.ownerDocument.documentElement.contains(this); }
  appendChild(child) { return this.insertBefore(child, null); }
  insertBefore(child, before) {
    if (child.parentNode) child.parentNode.removeChild(child);
    const i = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    if (i < 0) throw new Error('insertBefore: reference node is not a child');
    this.childNodes.splice(i, 0, child); child.parentNode = this; this.ownerDocument._mutated('insert', child); return child;
  }
  removeChild(child) {
    const i = this.childNodes.indexOf(child); if (i < 0) throw new Error('removeChild: not a child');
    this.childNodes.splice(i, 1); child.parentNode = null; this.ownerDocument._mutated('remove', child); return child;
  }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  compareDocumentPosition(other) { return this.contains(other) ? 16 : 0; }
  addEventListener(type, fn, opts) { this._listeners.push({ type, fn, capture: opts === true || !!(opts && opts.capture) }); }
  removeEventListener(type, fn, opts) { const capture = opts === true || !!(opts && opts.capture); this._listeners = this._listeners.filter(l => !(l.type === type && l.fn === fn && l.capture === capture)); }
  get textContent() { return this.nodeType === TEXT || this.nodeType === COMMENT ? this.nodeValue : this.childNodes.map(c => c.nodeType === COMMENT ? '' : c.textContent).join(''); }
  set textContent(v) {
    if (this.nodeType === TEXT || this.nodeType === COMMENT) { this.nodeValue = v; return; }
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = []; this.ownerDocument._mutated('clear', this);
    if (v !== '' && v !== null && v !== undefined) this.appendChild(this.ownerDocument.createTextNode(String(v)));
  }
}
class MiniText extends MiniNode {
  constructor(doc, data, comment = false) { super(doc, comment ? COMMENT : TEXT, comment ? '#comment' : '#text'); this._data = String(data); }
  get nodeValue() { return this._data; } set nodeValue(v) { this._data = String(v); this.ownerDocument._mutated('text', this); }
  get data() { return this._data; } set data(v) { this.nodeValue = v; }
}
class MiniElement extends MiniNode {
  constructor(doc, tag, ns) {
    super(doc, ELEMENT, ns === HTML_NS ? tag.toUpperCase() : tag);
    this.tagName = this.nodeName; this.localName = tag; this.namespaceURI = ns; this.attributes = new Map();
    const style = {}; this.style = { setProperty: (k, v) => { style[k] = v; }, removeProperty: (k) => { delete style[k]; }, getPropertyValue: (k) => style[k] || '', _raw: style };
  }
  setAttribute(n, v) { this.attributes.set(n, String(v)); this.ownerDocument._mutated('attr', this); }
  setAttributeNS(ns, n, v) { this.setAttribute(n, v); }
  getAttribute(n) { return this.attributes.has(n) ? this.attributes.get(n) : null; }
  hasAttribute(n) { return this.attributes.has(n); }
  removeAttribute(n) { if (this.attributes.delete(n)) this.ownerDocument._mutated('attr', this); }
  get className() { return this.getAttribute('class') || ''; } set className(v) { this.setAttribute('class', v); }
  get id() { return this.getAttribute('id') || ''; }
  get children() { return this.childNodes.filter(c => c.nodeType === ELEMENT); }
  get options() { const out = []; const walk = n => { for (const c of n.childNodes) { if (c.nodeType !== ELEMENT) continue; if (c.tagName === 'OPTION') out.push(c); else if (c.tagName === 'OPTGROUP') walk(c); } }; walk(this); return out; }
  get value() { if (this.tagName === 'OPTION') return this._value !== undefined ? this._value : (this.hasAttribute('value') ? this.getAttribute('value') : this.textContent); return this._value !== undefined ? this._value : ''; }
  set value(v) { this._value = v === null || v === undefined ? '' : String(v); }
  get innerHTML() { return this.childNodes.map(serialize).join(''); }
  set innerHTML(v) { this.textContent = ''; if (v) this.appendChild(this.ownerDocument.createTextNode(String(v))); }
  focus() { this.ownerDocument.activeElement = this; } blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; }
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  getClientRects() { return [{ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 1, height: 1 }]; }
  querySelectorAll(sel) { return []; }
  get outerHTML() { return serialize(this); }
}
class MiniDocument extends MiniNode {
  constructor() {
    super(null, DOCUMENT, '#document'); this.ownerDocument = this; this.mutations = 0; this.onMutate = null; this.activeElement = null;
    this.documentElement = this.createElement('html'); this.head = this.createElement('head'); this.body = this.createElement('body');
    this.childNodes.push(this.documentElement); this.documentElement.parentNode = this;
    this.documentElement.childNodes.push(this.head, this.body); this.head.parentNode = this.body.parentNode = this.documentElement;
  }
  createElement(tag) { return new MiniElement(this, tag, HTML_NS); }
  createElementNS(ns, tag) { return new MiniElement(this, tag, ns || HTML_NS); }
  createTextNode(d) { return new MiniText(this, d); }
  createComment(d) { return new MiniText(this, d, true); }
  createEvent() { return { initEvent() {} }; }
  getElementById(id) { return find(this.documentElement, n => n.nodeType === ELEMENT && n.id === id); }
  _mutated(kind, node) { this.mutations += 1; if (this.onMutate) this.onMutate(kind, node); }
}

// Install `window`/`document` globals for react-dom (must run before react-dom/client is imported) and return them.
export function installDom() {
  const document = new MiniDocument();
  const window = globalThis; // react-dom reads window.event, window.document, window.addEventListener, window.HTMLIFrameElement
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'self', { value: window, configurable: true, writable: true });
  if (!globalThis.HTMLIFrameElement) globalThis.HTMLIFrameElement = class HTMLIFrameElement {};
  if (!globalThis.HTMLElement) globalThis.HTMLElement = MiniElement;
  if (!globalThis.Node) globalThis.Node = MiniNode;
  const windowListeners = []; // window.addEventListener('online' | 'offline' | 'storage' | …) as the screen registers them
  globalThis.addEventListener = (type, fn) => { windowListeners.push({ type, fn }); };
  globalThis.removeEventListener = (type, fn) => { const i = windowListeners.findIndex(l => l.type === type && l.fn === fn); if (i >= 0) windowListeners.splice(i, 1); };
  globalThis.dispatchWindowEvent = (type) => { for (const l of [...windowListeners]) if (l.type === type) l.fn({ type }); };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
  if (!('onLine' in navigator)) Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.defaultView = window;
  return { window, document, windowListeners };
}

export const find = (root, pred) => { if (pred(root)) return root; for (const c of root.childNodes || []) { const hit = find(c, pred); if (hit) return hit; } return null; };
export const findAll = (root, pred, out = []) => { if (pred(root)) out.push(root); for (const c of root.childNodes || []) findAll(c, pred, out); return out; };
export const byText = (root, tag, text) => find(root, n => n.nodeType === ELEMENT && n.tagName === tag.toUpperCase() && n.textContent.trim() === text);
const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function serialize(node) {
  if (node.nodeType === TEXT) return escape(node.nodeValue);
  if (node.nodeType === COMMENT) return `<!--${node.nodeValue}-->`;
  if (node.nodeType === DOCUMENT) return serialize(node.documentElement);
  const attrs = [...node.attributes].map(([k, v]) => ` ${k}="${escape(v)}"`).join('');
  return `<${node.localName}${attrs}>${node.childNodes.map(serialize).join('')}</${node.localName}>`;
}

// Dispatch a DOM-style event the way a browser would reach React's root listeners: capture listeners on the container,
// then bubble listeners. React attaches both at the root container and reads event.target to find the fiber.
export function dispatch(container, target, type, init = {}) {
  const event = { type, target, currentTarget: container, bubbles: true, cancelable: true, timeStamp: Date.now(), defaultPrevented: false, eventPhase: 3, isTrusted: true, button: 0, buttons: 0, detail: 1,
    preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {}, ...init };
  for (const capture of [true, false]) for (const l of [...container._listeners]) if (l.type === type && l.capture === capture) l.fn(event);
  return event;
}
