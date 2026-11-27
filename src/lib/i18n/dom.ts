import { HINGLISH, isSafeUiPhrase, translateText, UI_CACHE_KEY } from './hinglish';
import type { TranslationResult } from './translate.functions';

type Run = (strings: string[]) => Promise<TranslationResult>;
type RecordValue = { original: string; rendered: string };
const allowed = 'button,a,label,h1,h2,h3,h4,th,p,span,li,[role=tab],[role=menuitem],legend,dt,option';
const chrome = 'button,label,h1,h2,h3,h4,th,[role=tab],[role=menuitem],legend';
const excluded = 'script,style,textarea,input,select,[contenteditable]:not([contenteditable="false"]),[translate="no"],.font-mono,[data-no-translate]';
const attributes = ['placeholder', 'title', 'aria-label'] as const;

/** One shared engine per document; no browser access until explicitly started. */
export function createDomTranslator(run: Run) {
  const texts = new WeakMap<Text, RecordValue>();
  const attrs = new WeakMap<Element, Map<string, RecordValue>>();
  const tracked = new Set<Text | Element>();
  const cache: Record<string, string> = Object.create(null);
  const unknown = new Set<string>();
  const attempted = new Set<string>();
  let active = false; let disposed = false; let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false; let aiPaused = false;
  const queue: Node[] = []; const queued = new Set<Node>();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(UI_CACHE_KEY) ?? '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved))
      for (const [key, value] of Object.entries(saved).slice(-3000))
        if (isSafeUiPhrase(key) && typeof value === 'string' && value.length <= 500 && !/[<>@\u0900-\u097f]/.test(value)) cache[key] = value;
  } catch { /* Storage is optional. */ }
  const root = () => document.querySelector('.dash-shell');
  function enqueue(node: Node) {
    if (disposed || !active || queued.has(node)) return;
    queue.push(node); queued.add(node);
    if (!frame) frame = requestAnimationFrame(flush);
  }
  function scheduleUnknown(value: string, element: Element, attribute = false) {
    // Never send data-cell text, editable values, links, paragraph content or
    // arbitrary spans to AI. The server independently repeats lexical filtering.
    if (aiPaused || element.closest('td,[role=cell],[role=rowheader]') ||
      !(attribute || element.closest(chrome)) || !isSafeUiPhrase(value) || attempted.has(value)) return;
    unknown.add(value);
    if (!timer && !inFlight) timer = setTimeout(() => { timer = undefined; void fetchUnknown(); }, 600);
  }
  async function fetchUnknown() {
    if (!active || disposed || inFlight || aiPaused) return;
    const batch = [...unknown].slice(0, 60);
    if (!batch.length) return;
    batch.forEach(value => { unknown.delete(value); attempted.add(value); });
    inFlight = true;
    try {
      const result = await run(batch);
      if (disposed) return;
      if (result.error) aiPaused = true;
      for (const item of result.items) {
        if (batch.includes(item.source) && typeof item.hinglish === 'string' && item.hinglish.length <= 500)
          cache[item.source] = item.hinglish;
      }
      const keys = Object.keys(cache);
      for (const key of keys.slice(0, Math.max(0, keys.length - 3000))) delete cache[key];
      if (!saveTimer) saveTimer = setTimeout(() => {
        saveTimer = undefined;
        try { localStorage.setItem(UI_CACHE_KEY, JSON.stringify(cache)); } catch { /* Optional. */ }
      }, 800);
      const shell = root(); if (shell) enqueue(shell);
    } catch { aiPaused = true; }
    finally {
      inFlight = false;
      if (active && !disposed && unknown.size && !aiPaused && !timer)
        timer = setTimeout(() => { timer = undefined; void fetchUnknown(); }, 600);
    }
  }
  function translated(value: string, element: Element, attribute = false) {
    const direct = translateText(value);
    if (direct !== null) return direct;
    const ai = cache[value.trim()];
    if (ai !== undefined) {
      const start = value.indexOf(value.trim());
      return value.slice(0, start) + ai + value.slice(start + value.trim().length);
    }
    scheduleUnknown(value.trim(), element, attribute);
    return null;
  }
  function process(node: Node) {
    if (!node.isConnected) return;
    const element = node instanceof Element ? node : node.parentElement;
    if (!element || element.closest(excluded)) {
      // Inputs themselves are excluded from text walking, but their chrome
      // attributes still need translation; never inspect or modify input.value.
      if (!(node instanceof HTMLInputElement) || node.closest('[data-no-translate],[translate="no"],.font-mono,[contenteditable]:not([contenteditable="false"])')) return;
    }
    if (node instanceof Text) {
      if (!element?.closest(allowed) || element.closest('td,[role=cell]') && !element.closest('button,a')) return;
      const value = node.nodeValue ?? '';
      let rec = texts.get(node);
      if (!rec || value !== rec.rendered) rec = { original: value, rendered: value };
      if (!rec.original.trim() || rec.original.trim().length > 200) return;
      const result = translated(rec.original, element);
      if (result !== null) {
        rec.rendered = result; texts.set(node, rec); tracked.add(node);
        if (node.nodeValue !== result) node.nodeValue = result;
      }
    } else if (node instanceof Element) {
      for (const name of attributes) {
        const value = node.getAttribute(name);
        if (value === null || !value.trim() || value.trim().length > 200) continue;
        let map = attrs.get(node);
        if (!map) { map = new Map(); attrs.set(node, map); }
        let rec = map.get(name);
        if (!rec || value !== rec.rendered) rec = { original: value, rendered: value };
        const result = translated(rec.original, node, true);
        if (result !== null) {
          rec.rendered = result; map.set(name, rec); tracked.add(node);
          if (value !== result) node.setAttribute(name, result);
        }
      }
      if (!node.matches('input,textarea,select')) for (const child of node.childNodes) enqueue(child);
    }
  }
  function flush() {
    frame = 0;
    // Disconnect only for our synchronous writes. Previously queued React
    // mutations have already been captured by the observer callback.
    observer.disconnect();
    const start = performance.now(); let count = 0;
    while (queue.length && count++ < 150 && performance.now() - start < 5) {
      const node = queue.pop()!; queued.delete(node);
      if (active && root()?.contains(node)) process(node);
    }
    observe();
    if (queue.length && !frame) frame = requestAnimationFrame(flush);
    if (!queue.length) for (const node of tracked) if (!node.isConnected) tracked.delete(node);
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') for (const node of record.addedNodes) enqueue(node);
      else enqueue(record.target);
    }
  });
  function observe() {
    // Observe the document so dashboard navigation/replaced shells also work.
    if (active && !disposed) observer.observe(document.body, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: [...attributes],
    });
  }
  function restore() {
    observer.disconnect();
    for (const node of tracked) {
      if (node instanceof Text) {
        const rec = texts.get(node);
        if (rec && node.nodeValue === rec.rendered) node.nodeValue = rec.original;
      } else {
        for (const [name, rec] of attrs.get(node) ?? [])
          if (node.getAttribute(name) === rec.rendered) node.setAttribute(name, rec.original);
      }
    }
    tracked.clear(); queue.length = 0; queued.clear();
    cancelAnimationFrame(frame); frame = 0;
    clearTimeout(timer); timer = undefined;
  }
  return {
    setLanguage(hinglish: boolean) {
      active = hinglish;
      document.documentElement.lang = hinglish ? 'hi-Latn' : 'en';
      if (!hinglish) restore();
      else { observe(); const shell = root(); if (shell) enqueue(shell); }
    },
    dispose() { active = false; disposed = true; restore(); clearTimeout(saveTimer); },
  };
}
