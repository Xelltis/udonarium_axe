/** What the names of the caches begin with that `src/sw.js` holds the files of the app in. */
const KEPT_APP = 'axe-app';

/** Lets go of the files of the app held in this browser to open it without a connection, and of what holds them. */
export async function forgetKeptApp(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  // The pages open now go on asking through it until they are closed, and it would hold their files again.
  registration?.active?.postMessage({ type: 'axe:letGo' });
  await registration?.unregister();
  if (typeof caches === 'undefined') return;
  const names = (await caches.keys()).filter((name) => name.startsWith(KEPT_APP));
  await Promise.all(names.map((name) => caches.delete(name)));
}
