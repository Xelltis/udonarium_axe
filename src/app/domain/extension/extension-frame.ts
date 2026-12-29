import { isExtensionPath } from '@axe/domain/extension/extension-manifest';

/**
 * What a frame an extension runs in is let do: run its scripts, and hear of its own forms, which the policy lets send
 * nothing anywhere. It is let nothing that would make it one with Axe's own pages.
 */
export const EXTENSION_SANDBOX = 'allow-scripts allow-forms';

/** A file of an extension as its page is given it: words as they are, and anything else as a data address. */
export type ExtensionFile = { readonly words: string } | { readonly address: string };
export type ExtensionFiles = ReadonlyMap<string, ExtensionFile>;

/**
 * What an extension's page may reach, written for the browser to hold it to: nothing but itself and the sites it named
 * and was let reach. No frame may be opened in it, itself included, so that its page cannot be taken elsewhere with what
 * it read in the address.
 */
export function extensionPolicy(hosts: readonly string[]): string {
  const sites = hosts.join(' ');
  const andSites = sites ? ` ${sites}` : '';
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    `img-src data: blob:${andSites}`,
    `media-src data: blob:${andSites}`,
    'font-src data:',
    `connect-src ${sites || "'none'"}`,
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "webrtc 'block'",
  ].join('; ');
}

/** Hands on what the extension and Axe say to each other, and lets nobody else have a word. */
const RELAY = `
  const inner = document.querySelector('iframe');
  addEventListener('message', (event) => {
    if (event.source === inner.contentWindow) parent.postMessage(event.data, '*');
    else if (event.source === parent) inner.contentWindow.postMessage(event.data, '*');
  });
  inner.srcdoc = PAGE;`;

/**
 * The document an extension runs in, for a frame kept apart from Axe ({@link EXTENSION_SANDBOX}): a page of Axe's own
 * that holds the policy, and within it, in a frame the policy lets go nowhere, the extension's.
 */
export function extensionDocument(page: string, hosts: readonly string[]): string {
  const relay = RELAY.replace('PAGE', () => JSON.stringify(page).replaceAll('<', '\\u003c'));
  return (
    `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${extensionPolicy(hosts)}">` +
    '<style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style>' +
    `<body><iframe sandbox="${EXTENSION_SANDBOX}"></iframe><script>${relay}</script></body>`
  );
}

/** The path of a file named from another, within the zip; empty for one that is somewhere else. */
export function resolved(from: string, named: string): string {
  if (/^[a-z][a-z\d+.-]*:|^\/\//i.test(named)) return '';
  const parts = named.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of named.replace(/[?#].*$/, '').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  const path = parts.join('/');
  return isExtensionPath(path) ? path : '';
}
