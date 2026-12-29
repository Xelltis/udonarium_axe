import { type ExtensionFiles, resolved } from '@axe/domain/extension/extension-frame';

/** What every extension finds in its page before anything of its own runs: the way to call Axe, and nothing else. */
const FOUNDATION = `(() => {
  const waiting = new Map();
  const listeners = new Set();
  let last = 0;
  const ask = (message) => new Promise((resolve, reject) => {
    const id = ++last;
    waiting.set(id, { resolve, reject });
    parent.postMessage({ ...message, id }, '*');
  });
  addEventListener('message', (event) => {
    if (event.source !== parent || !event.data) return;
    const { type, id, ok, value, error } = event.data;
    if (type === 'axe:changed') for (const listener of [...listeners]) listener();
    if (type !== 'axe:answer' || !waiting.has(id)) return;
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (ok) resolve(value);
    else reject(Object.assign(new Error(error?.message ?? 'refused'), { code: error?.code ?? 'failed' }));
  });
  window.axe = Object.freeze({
    call: (tool, args = {}) => ask({ type: 'axe:call', tool, args }),
    file: (path) => ask({ type: 'axe:file', path }),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
})();`;

/** The page of an extension with every file of its own it names written into it, as nothing can be fetched from there. */
export function extensionPage(entry: string, files: ExtensionFiles): string | null {
  const opened = files.get(entry);
  if (!opened || !('words' in opened)) return null;
  const page = new DOMParser().parseFromString(opened.words, 'text/html');
  const fileAt = (written: string | null) => files.get(resolved(entry, written ?? '')) ?? null;
  for (const script of page.querySelectorAll('script[src]')) {
    const file = fileAt(script.getAttribute('src'));
    script.removeAttribute('src');
    script.textContent = file && 'words' in file ? inScript(file.words) : '';
  }
  for (const link of page.querySelectorAll('link[rel~="stylesheet"][href]')) {
    const href = link.getAttribute('href') ?? '';
    const file = fileAt(href);
    const style = page.createElement('style');
    style.textContent = file && 'words' in file ? withAddresses(file.words, resolved(entry, href), files) : '';
    link.replaceWith(style);
  }
  for (const element of page.querySelectorAll('img[src], audio[src], video[src], source[src]')) {
    const file = fileAt(element.getAttribute('src'));
    if (file) element.setAttribute('src', 'address' in file ? file.address : '');
  }
  for (const style of page.querySelectorAll('style')) {
    style.textContent = withAddresses(style.textContent ?? '', entry, files).replace(/<\/style/gi, '<\\/style');
  }
  const foundation = page.createElement('script');
  foundation.textContent = FOUNDATION;
  page.head.prepend(foundation);
  return `<!doctype html>${page.documentElement.outerHTML}`;
}

/** The addresses a sheet of styles names, of files that came with it, written into it. */
function withAddresses(sheet: string, at: string, files: ExtensionFiles): string {
  return sheet.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, _quote: string, named: string) => {
    const file = files.get(resolved(at, named));
    return file && 'address' in file ? `url("${file.address}")` : whole;
  });
}

/** Words put within a script tag, none of which may close it. */
function inScript(words: string): string {
  return words.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}
