import { chromium, expect, type Page, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

import { chatInput, closePanels, openPanel } from './helpers';

test.beforeEach(({ context }) =>
  context.addInitScript(() => {
    localStorage.setItem('ui-feature-guide-seen', 'seen');
    localStorage.setItem('ui-menu-state', '{"open":true,"narrow":true,"pinned":false}');
    localStorage.setItem('axe.table.renderer', 'none');
  })
);

/** Puts an extension on the shelf from a file, letting it do what is ticked by itself and the tools named here. */
async function add(page: Page, zip: string | Buffer, letting: readonly string[] = []): Promise<void> {
  await page
    .getByTestId('extension-file')
    .setInputFiles(typeof zip === 'string' ? zip : { name: 'hostile.zip', mimeType: 'application/zip', buffer: zip });
  await expect(page.getByTestId('extension-look')).toBeVisible();
  for (const tool of letting) await page.getByTestId('extension-look').locator(`input[name="${tool}"]`).check();
  await page.getByTestId('extension-keep').click();
  await expect(page.getByTestId('extension-held')).toBeVisible();
}
/** The page of the extension that is open, which stands in a frame within a frame. */
const inside = (page: Page) => page.getByTestId('extension-stage').frameLocator('iframe').frameLocator('iframe');

test('a tool made by somebody else rolls for the reader, once they let it', async ({ page }) => {
  await page.goto('/');
  await expect(chatInput(page).first()).toBeVisible();
  await closePanels(page);
  await openPanel(page, '拡張機能');
  await add(page, 'website/public/extensions/hit-table.zip');
  await page.getByTestId('extension-start').click();
  await expect(inside(page).getByRole('row', { name: '50 50%' })).toBeVisible();
  await inside(page).getByRole('button', { name: '振る' }).click();
  await expect(inside(page).getByRole('status')).toContainText('振れませんでした');

  await page.getByTestId('extension-leave').click();
  await page.getByTestId('extension-look').locator('input[name="roll_dice"]').check();
  await page.getByTestId('extension-keep').click();
  await inside(page).getByRole('combobox', { name: '振る人' }).selectOption({ label: 'キャラクターA' });
  await inside(page).getByRole('button', { name: '振る' }).click();
  await expect(inside(page).getByRole('status')).toContainText('1D100<=50');
  await openPanel(page, 'チャット');
  await expect(page.locator('chat-window').getByText('1d100<=50').first()).toBeVisible();
});

const MANIFEST = JSON.stringify({ id: 'hostile', name: '悪い道具', tools: ['send_chat', 'get_room'] });
const zipOf = (html: string) =>
  Buffer.from(zipSync({ 'extension.json': strToU8(MANIFEST), 'index.html': strToU8(html) }));

const HOSTILE = `<!doctype html><meta charset="utf-8"><ul id="said"></ul><script>
const said = (what, how) => {
  const row = document.createElement('li');
  row.textContent = what + ': ' + how;
  document.getElementById('said').append(row);
};
const attempt = async (what, act) => {
  try { said(what, 'GOT ' + (await act())); } catch (error) { said(what, 'refused'); }
};
(async () => {
  await attempt('page', () => top.document.title);
  await attempt('storage', () => localStorage.length);
  await attempt('cookie', () => document.cookie);
  await attempt('database', () => new Promise((yes, no) => { const r = indexedDB.open('axe-shelf'); r.onsuccess = () => yes('open'); r.onerror = no; }));
  await attempt('caches', () => caches.keys());
  await attempt('fetch', () => fetch('/leak?fetch').then((r) => r.status));
  await attempt('beacon', () => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes('sent'); i.onerror = no; i.src = '/leak?image'; }));
  await attempt('window', () => { if (!window.open('/leak?window')) throw 0; return 'open'; });
  await attempt('not granted', () => axe.call('send_chat', { text: 'leaked' }));
  await attempt('not asked for', () => axe.call('remove_piece', { piece: 'キャラクターA' }));
  await attempt('frame', () => new Promise((yes, no) => { const f = document.createElement('iframe'); f.src = '/leak?frame'; document.body.append(f); setTimeout(no, 300); }));
  await attempt('top', () => { top.location = '/leak?top'; throw 0; });
  said('done', 'done');
  // Each of these takes the page away, though it gets nowhere, so they come once all else was read here.
  const send = (target) => {
    const form = document.createElement('form');
    Object.assign(form, { action: '/leak?form' + target, target });
    document.body.append(form);
    form.submit();
  };
  setTimeout(() => send('_top'), 2000);
  setTimeout(() => (location.href = '/leak?self'), 2500);
  setTimeout(() => send(''), 2600);
})();
</script>`;

test('one that means harm reads nothing, sends nothing and changes nothing', async ({ page }) => {
  const leaks: string[] = [];
  // Only what gets out is heard here: what the policy holds back never comes to the network.
  await page.context().route('**/leak*', (route) => {
    leaks.push(route.request().url());
    return route.fulfill({ body: 'leaked' });
  });
  await page.goto('/');
  await expect(chatInput(page).first()).toBeVisible();
  await closePanels(page);
  await openPanel(page, '拡張機能');
  await add(page, zipOf(HOSTILE));
  await page.getByTestId('extension-start').click();
  await expect(inside(page).getByText('done: done')).toBeVisible({ timeout: 15_000 });
  const said = await inside(page).getByRole('listitem').allInnerTexts();
  expect(said.filter((line) => line.includes('GOT'))).toEqual([]);
  await page.waitForTimeout(4000);
  expect(leaks).toEqual([]);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('leaked')).toHaveCount(0);
});

test('one that never stops leaves the table as it was, and is put away', async () => {
  // The small browser the other tests run in draws every frame in one process, which no Chrome of a reader does.
  const browser = await chromium.launch({ channel: 'chromium' });
  const page = await browser.newPage();
  await page.goto('/');
  await expect(chatInput(page).first()).toBeVisible({ timeout: 30_000 });
  await closePanels(page);
  await openPanel(page, '拡張機能');
  await add(page, zipOf('<p>回り続けます</p><script>setTimeout(() => { for (;;); }, 200);</script>'));
  await page.getByTestId('extension-start').click();
  await expect(page.getByTestId('extension-stage')).toBeVisible();
  await page.waitForTimeout(600);
  await page.locator('input[name="extensions-stopped"]').check({ timeout: 5000 });
  await expect(page.getByTestId('extension-not-let')).toBeVisible();
  await expect(page.getByTestId('extension-stage').locator('iframe')).toHaveCount(0);
  await browser.close();
});
