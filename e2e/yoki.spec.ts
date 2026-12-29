import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { closePanels, openSaveLoad, whenAppReady } from './helpers';
import { piece } from './see-through-helpers';

const YOKI = 'https://yoki.example';
const SHEET = 'https://charasheet.vampire-blood.net/123';
const SECRET = '依頼人は、死んだはずの姉だ。';

const session = {
  type: 'yoki:session',
  v: 1,
  group: { name: '金曜の卓', url: `${YOKI}/g/1` },
  session: {
    id: 'S012',
    name: '霧の館',
    system: 'CoC7',
    date: '2027-01-10',
    start: '21:00',
    end: '24:00',
    zone: 'Asia/Tokyo',
    gms: ['しん'],
    members: ['あかり', 'れん', 'みお'],
    watch: [],
  },
  slots: [
    { pos: 1, label: '探偵', summary: '館に招かれた。', secret: SECRET, assigned: 'あかり' },
    { pos: 2, label: '記者', summary: '<img src=x onerror=alert(1)>', secret: '', assigned: '' },
  ],
  sheets: [
    { member: 'あかり', pc: '三島', url: SHEET },
    { member: 'れん', pc: '東', url: 'https://sheets.example/7' },
  ],
};

/** The page of Yoki, whose button opens Axe and hands the session to it the way Yoki does. */
function yokiPage(axe: string): string {
  return `<!doctype html><meta charset="utf-8"><button>Axeで部屋を用意する</button><output></output><script>
    const session = ${JSON.stringify(session).replaceAll('<', '\\u003c')};
    document.querySelector('button').onclick = () => {
      const nonce = crypto.randomUUID();
      const said = new URLSearchParams({ v: '1', o: location.origin, n: nonce });
      const axe = window.open(${JSON.stringify(axe)} + '#from-yoki?' + said, '_blank');
      window.addEventListener('message', function hear(event) {
        if (event.origin !== new URL(${JSON.stringify(axe)}).origin || event.source !== axe) return;
        if (event.data?.type !== 'axe:ready' || event.data.nonce !== nonce) return;
        window.removeEventListener('message', hear);
        axe.postMessage({ ...session, nonce }, event.origin);
        document.querySelector('output').textContent = 'handed';
      });
    };
  </script>`;
}

test.describe('a room laid out from Yoki', () => {
  let asked: string[];

  test.beforeEach(async ({ context, baseURL }) => {
    asked = [];
    await context.route(`${YOKI}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: yokiPage(`${baseURL}/`) })
    );
    await context.route('https://charasheet.vampire-blood.net/**', (route) => {
      asked.push(route.request().url());
      const data = { name: '三島', status: [{ label: 'HP', value: 11, max: 11 }] };
      return route.fulfill({ json: { kind: 'character', data }, headers: { 'access-control-allow-origin': '*' } });
    });
  });

  async function openFromYoki(page: Page): Promise<Page> {
    await page.goto(`${YOKI}/g/1`);
    const opened = page.waitForEvent('popup');
    await page.getByRole('button').click();
    const axe = await opened;
    await expect(axe.getByTestId('yoki-from')).toContainText('S012 霧の館', { timeout: 30_000 });
    return axe;
  }

  test('makes nothing until it is told to, then the pieces and the handouts, the secret nowhere in its address', async ({
    page,
  }) => {
    const axe = await openFromYoki(page);
    await expect(axe.getByTestId('yoki-from')).toContainText('yoki.example');
    await expect(axe.getByTestId('yoki-people')).toContainText('みお');
    await expect(axe.getByTestId('yoki-sites')).toContainText('charasheet.vampire-blood.net');
    expect(asked).toEqual([]);
    expect(new URL(axe.url()).hash).toBe('');
    expect(await axe.evaluate(() => window.opener)).toBeNull();

    await axe.getByTestId('yoki-prepare').click();
    await expect(axe.getByTestId('yoki-sheet')).toHaveCount(2, { timeout: 20_000 });
    expect(asked).toEqual([`${SHEET}.js`]);
    await expect(axe.getByTestId('yoki-sheet').nth(1)).toContainText('れん');
    await whenAppReady(axe);

    await axe.getByTestId('yoki-handouts').click();
    await expect(axe.getByTestId('handout-role')).toHaveCount(2);
    await expect(axe.getByTestId('handout-role').first()).toContainText('あかり');
    await axe.getByTestId('handout-role-head').first().click();
    await expect(axe.getByTestId('handout-back-words').first()).toHaveValue(SECRET);
    await expect(axe.locator('handout-panel img[src="x"]')).toHaveCount(0);
    await expect(piece(axe, '三島')).toBeVisible();
    await expect(piece(axe, 'キャラクターA')).toHaveCount(0);

    // The next session goes on from the room as it was saved, which holds all of this already.
    await closePanels(axe);
    const saving = axe.waitForEvent('download');
    await openSaveLoad(axe);
    await axe.getByTestId('save-load-save').click();
    const saved = await (await saving).path();
    const next = await openFromYoki(page);
    await next.getByTestId('yoki-onto').click();
    await next
      .getByTestId('yoki-file')
      .setInputFiles({ name: 'room.zip', mimeType: 'application/zip', buffer: readFileSync(saved) });
    await next.getByTestId('yoki-prepare').click();
    await expect(next.getByTestId('yoki-sheet').first()).toContainText('前からあります', { timeout: 30_000 });
    expect(asked).toHaveLength(1);
    await next.getByTestId('yoki-handouts').click();
    await expect(next.getByTestId('handout-role')).toHaveCount(2);
    await expect(piece(next, '三島')).toHaveCount(1);
  });

  test('says to open it again where the page it came from is gone', async ({ page, baseURL }) => {
    await page.goto(`${baseURL}/#from-yoki?${new URLSearchParams({ v: '1', o: YOKI, n: 'word' })}`);
    await expect(page.getByTestId('yoki-problem')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('yoki-leave').click();
    await expect(page.getByTestId('yoki-door')).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe('');
  });
});
