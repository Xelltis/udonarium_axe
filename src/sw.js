// Keeps the files of the app in this browser, so that it opens again without a connection.
//
// This file knows nothing of which version of the app it serves, so it stays the same from one to the next and there is
// never an old one of it to be waited out. The files are kept apart by build, which the page tells by the name of its
// first script, so that those of two builds never come together. What is not the app's own is let by untouched.
'use strict';

const PAGE = self.registration.scope;
const KEPT = 'axe-app:';
const NOTES = 'axe-app-notes';
const NOW = new URL('now.json', PAGE).href;
/** How long the site is waited on where the same is held here, in milliseconds. */
const PATIENCE_MS = 3000;

/** A file whose name tells what is in it, which is the same wherever and whenever it is found. */
const NAMED_BY_CONTENT = /^[\w.-]+-[\w-]{8}\.(?:js|css)$/;
/** What is written over in place, by whoever runs the site or by the next version: asked for anew each time. */
const WRITTEN_OVER = /^assets\/(?:config\.json$|i18n\/)/;
/** A page of its own that a login comes back to. */
const NOT_OURS = /^assets\/login-callback\.html$/;
const FIRST_SCRIPT = /<script[^>]+src="(main-[\w-]+\.js)"/;

/** Which build each open page is of; asked of the notes where this was put to sleep in between. */
const buildOf = new Map();
/** Whether it was told to let go of everything: pages open now still ask through it until they are closed. */
let isLettingGo = false;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const path = pathOf(request.url);
  if (request.method !== 'GET' || path === null || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(openPage(event));
  } else if (WRITTEN_OVER.test(path)) {
    event.respondWith(askedAnew(event));
  } else if (isKept(path)) {
    event.respondWith(kept(event, path));
  }
});

self.addEventListener('message', (event) => {
  const { type, build, files } = event.data ?? {};
  if (type === 'axe:letGo') event.waitUntil(letGo());
  if (type !== 'axe:opened' || typeof build !== 'string' || !Array.isArray(files)) return;
  if (event.source) buildOf.set(event.source.id, build);
  event.waitUntil(settle(build, files));
});

/** Lets go of every file, and holds none from then on. With no notes left, it goes by none once put to sleep either. */
async function letGo() {
  isLettingGo = true;
  buildOf.clear();
  const names = (await caches.keys()).filter((name) => name.startsWith(KEPT) || name === NOTES);
  await Promise.all(names.map((name) => caches.delete(name)));
}

/** A file as it is held for a build, or undefined where it is not. */
function heldFor(build, asked, options) {
  return build ? caches.match(asked, { ...options, cacheName: KEPT + build }) : undefined;
}

/** The path of a file under where the app lies, or null for one that lies elsewhere. */
function pathOf(address) {
  const url = new URL(address);
  return url.href.startsWith(PAGE) ? url.href.slice(PAGE.length).replace(/[?#].*$/, '') : null;
}

function isKept(path) {
  if (NAMED_BY_CONTENT.test(path) || path === 'favicon.svg' || path === 'manifest.webmanifest') return true;
  return path.startsWith('assets/') && !WRITTEN_OVER.test(path) && !NOT_OURS.test(path);
}

/** The page as the site has it now, so that nobody opens a version gone by; as it was held where the site is out of reach. */
async function openPage(event) {
  const { now } = await notes();
  const held = await heldFor(now, PAGE);
  try {
    const answer = await within(fetch(PAGE, { cache: 'no-cache' }), held);
    if (!answer.ok && held) throw new Error(`the site answered ${answer.status}`);
    const words = await answer.text();
    const build = FIRST_SCRIPT.exec(words)?.[1];
    const page = () =>
      new Response(words, { status: answer.status, headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (answer.ok && build) {
      buildOf.set(event.resultingClientId, build);
      event.waitUntil(put(build, PAGE, page()));
    }
    return page();
  } catch (reason) {
    if (!held) throw reason;
    buildOf.set(event.resultingClientId, now);
    return held;
  }
}

/** What is written over in place: as the site has it now, or as it was held where the site is out of reach. */
async function askedAnew(event) {
  const { request } = event;
  const build = await buildFor(event);
  const held = await heldFor(build, request, { ignoreSearch: true });
  try {
    const answer = await within(fetch(request), held);
    if (answer.ok && build) event.waitUntil(put(build, withoutQuery(request.url), answer.clone()));
    return answer.ok || !held ? answer : held;
  } catch (reason) {
    if (!held) throw reason;
    return held;
  }
}

/** A file of the app: the one held for the build that asks for it, or else fetched, and held from then on. */
async function kept(event, path) {
  const { request } = event;
  const build = await buildFor(event);
  if (!build) return fetch(request);
  const held = await heldFor(build, request);
  if (held) return held;
  const alike = NAMED_BY_CONTENT.test(path) ? await caches.match(request) : undefined;
  const answer = alike ?? (await fetch(request));
  if (answer.status === 200 && !answer.redirected) event.waitUntil(put(build, request.url, answer.clone()));
  return answer;
}

/** Holds what a page was opened with, now that it is known to open, and lets go of all but it and the one before. */
async function settle(build, files) {
  const cache = await caches.open(KEPT + build);
  if (!(await cache.match(PAGE))) {
    const answer = await fetch(PAGE, { cache: 'no-cache' });
    const words = await answer.text();
    if (!answer.ok || FIRST_SCRIPT.exec(words)?.[1] !== build) return;
    await cache.put(PAGE, new Response(words, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  }
  await Promise.all(files.map((file) => hold(cache, `${file}`).catch(() => undefined)));
  const { now, before } = await notes();
  const next = { now: build, before: now === build ? before : now };
  await (await caches.open(NOTES)).put(NOW, new Response(JSON.stringify(next)));
  const left = [next.now, next.before].map((one) => KEPT + one);
  for (const name of await caches.keys()) {
    if (name.startsWith(KEPT) && !left.includes(name)) await caches.delete(name);
  }
}

async function hold(cache, file) {
  const path = pathOf(file);
  if (path === null) return;
  const isWrittenOver = WRITTEN_OVER.test(path);
  if (!isWrittenOver && !isKept(path)) return;
  const address = isWrittenOver ? withoutQuery(file) : file;
  if (await cache.match(address)) return;
  const answer = await fetch(file, isWrittenOver ? {} : { cache: 'force-cache' });
  if (answer.status === 200 && !answer.redirected) await cache.put(address, answer);
}

async function put(build, address, answer) {
  if (isLettingGo) return;
  try {
    await (await caches.open(KEPT + build)).put(address, answer);
  } catch {
    // There may be no room left in this browser, and the app goes on without this file held.
  }
}

async function buildFor(event) {
  if (isLettingGo) return undefined;
  return buildOf.get(event.clientId) ?? (await notes()).now;
}

async function notes() {
  const written = await caches.match(NOW, { cacheName: NOTES });
  return written ? written.json() : {};
}

/** Waits on the site for as long as it takes, or for no longer than a while where the same is held here. */
function within(answer, held) {
  if (!held) return answer;
  return Promise.race([
    answer,
    new Promise((_, refuse) => setTimeout(() => refuse(new Error('the site is slow to answer')), PATIENCE_MS)),
  ]);
}

function withoutQuery(address) {
  return address.replace(/[?#].*$/, '');
}

// ---- what a room server tells while the page is closed ----

/** Where the page leaves the words of the notices, in the language of whoever reads them, and the way into each room. */
const PUSH_CACHE = 'axe-push';
const NOTICE_ICON = new URL('assets/icons/icon-180.png', PAGE).href;
/** How long an open page is given to say whether it is in the room a notice is of, in milliseconds. */
const ASK_MS = 500;

self.addEventListener('push', (event) => event.waitUntil(tell(readPush(event.data))));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { room, stop } = event.notification.data ?? {};
  event.waitUntil(event.action === 'stop' && stop ? stopTelling(room, stop) : enter(room));
});

function readPush(data) {
  try {
    return data?.json() ?? {};
  } catch {
    return {};
  }
}

/**
 * Shows what the server told: the name of the room, and that it is the reader's turn, that somebody whispers to them and
 * the like. A browser wants a notice for every push, so one that cannot be read is shown by the name of the app alone.
 */
async function tell({ kind, room, roomName, by, words, more, stop }) {
  const told = (await leftWord('words.json')) ?? {};
  const line = `${told[kind] ?? ''}`.replaceAll('{by}', `${by ?? ''}`);
  const rest = more > 0 ? `${told.more ?? ''}`.replaceAll('{count}', `${more}`) : '';
  await self.registration.showNotification(`${roomName || 'Udonarium Axe'}`, {
    body: [line, words, rest].filter(Boolean).join('\n'),
    icon: NOTICE_ICON,
    tag: `${room} ${kind}`,
    renotify: true,
    data: { room, stop },
    actions: stop && told.stop ? [{ action: 'stop', title: told.stop }] : [],
  });
}

/**
 * Has the server tell this browser of the room no more, by the address it gave for it with the notice, and leaves word
 * for the page not to ask for it again.
 */
async function stopTelling(room, address) {
  await fetch(address, { method: 'POST' });
  const cache = await caches.open(PUSH_CACHE);
  await cache.put(wordAt(`${encodeURIComponent(room)}.json`), new Response('{"isStopped":true}'));
}

/** Brings forward the page that is in the room, or opens one on the way into it. */
async function enter(room) {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const page of pages) if (await isIn(page, room)) return page.focus();
  const { link } = (await leftWord(`${encodeURIComponent(room)}.json`)) ?? {};
  return self.clients.openWindow(typeof link === 'string' && link.startsWith(PAGE) ? link : PAGE);
}

function isIn(page, room) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => resolve(data === true);
    setTimeout(() => resolve(false), ASK_MS);
    page.postMessage({ type: 'axe:isIn', room }, [port2]);
  });
}

function wordAt(name) {
  return new URL(`push/${name}`, PAGE).href;
}

async function leftWord(name) {
  const written = await caches.match(wordAt(name), { cacheName: PUSH_CACHE });
  return written ? written.json() : null;
}
