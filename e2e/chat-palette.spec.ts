import { expect, Locator, Page, test } from '@playwright/test';

import {
  becomeGm,
  chatInput,
  clickIntoEditor,
  createCharacter,
  expectChatText,
  openPalette,
  panelAtRest,
  sendMenuEvent,
  showMiniPlayer,
  waitAppReady,
  writePalette,
} from './helpers';

const pieceNamed = (page: Page, name: string) => page.locator('game-character').filter({ hasText: name }).first();
const said = (page: Page, text: string) => page.locator('chat-tab chat-message').filter({ hasText: text });

/** Presses a line twice as a hand does, each press held, so that the page draws between the two. */
async function pressTwice(line: Locator): Promise<void> {
  await line.dblclick({ delay: 60 });
}

/** Takes hold of something and lets it go at a point of the page, held on the way for the page to draw it carried. */
async function carry(page: Page, from: Locator, to: { x: number; y: number }): Promise<void> {
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 3 });
  await page.mouse.up();
}

test.describe('the palettes of several pieces in the chat window', () => {
  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
  });

  /**
   * A game master halfway through a narration rolls for two pieces, turning from the palette of one to
   * that of the other, and goes on with the narration as themselves: neither the words nor the speaker
   * were given up.
   */
  test('are said each as their piece, and leave the words being written and who writes them as they were', async ({
    page,
  }) => {
    await becomeGm(page);
    const window = page.locator('chat-window').first();
    const input = chatInput(window);
    await input.fill('扉がきしみ、');
    await openPalette(page, pieceNamed(page, 'キャラクターA'));
    const pane = await openPalette(page, pieceNamed(page, 'モンスターA'));

    for (const kind of ['キャラクター', 'モンスター']) {
      const name = `${kind}A`;
      await pane.getByTestId('palette-piece').filter({ hasText: kind }).click();
      const line = pane.getByTestId('palette-line-name').filter({ hasText: '敏捷度判定' });
      await line.click();
      await expect(window.getByTestId('chat-input-lent-line')).toContainText(name);
      await window.getByTestId('chat-input-lent-line-away').click();
      await expectChatText(input, '扉がきしみ、');

      await pressTwice(line);
      await expect(said(page, `<BCDice：${name}>`).first()).toBeVisible({ timeout: 15000 });
      await expectChatText(input, '扉がきしみ、');
    }

    await input.press('End');
    await page.keyboard.type('開いた。');
    await input.press('Enter');
    await expect(said(page, '扉がきしみ、開いた。')).toContainText('プレイヤー');
  });

  /**
   * A game master who runs two sides lets the palettes out of the chat, puts the names in the order they act in,
   * and gives one a window of its own to say its lines from while the chat goes on being theirs.
   */
  test('are put in order by their names, and one let out by its name says its lines from a box of its own', async ({
    page,
  }) => {
    await becomeGm(page);
    await openPalette(page, pieceNamed(page, 'キャラクターA'));
    const pane = await openPalette(page, pieceNamed(page, 'モンスターA'));
    await pane.getByTestId('chat-palette-let-out').click();
    const windows = page.locator('chat-palette');
    const names = windows.first().getByTestId('palette-piece');
    await expect(names.first()).toContainText('キャラクター');
    await panelAtRest(windows.first());

    const first = (await names.first().boundingBox())!;
    await carry(page, names.last(), { x: first.x + 4, y: first.y + first.height / 2 });
    await expect(names.first()).toContainText('モンスター');

    const chat = (await page.locator('chat-window').first().boundingBox())!;
    await carry(page, names.first(), { x: chat.x + 120, y: 120 });
    await expect(windows).toHaveCount(2);
    const apart = windows.last();
    await panelAtRest(apart);

    await apart.getByTestId('palette-show-box').click();
    await apart.getByTestId('palette-line-name').filter({ hasText: '敏捷度判定' }).click();
    await apart.locator('chat-input .ProseMirror').press('Enter');
    await expect(said(page, '<BCDice：モンスターA>').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('chat-window').first().getByTestId('chat-input-lent-line')).toHaveCount(0);
  });

  /** A line pressed takes a figure typed at once into its roll, and its mark sends a line at one press. */
  test('take a figure typed after a line is pressed into the roll, and send one at a press on its mark', async ({
    page,
  }) => {
    const pane = await openPalette(page, pieceNamed(page, 'キャラクターA'));
    await writePalette(page, pane, '2d6+7 命中\n2d6+4 回避');

    await pane.getByText('命中').click();
    await page.keyboard.type('+2');
    await page.keyboard.press('Enter');
    await expect(said(page, '(2D6+7+2)')).toHaveCount(1, { timeout: 15000 });

    await pane.getByTestId('palette-line').filter({ hasText: '回避' }).getByTestId('palette-line-send').click();
    await expect(said(page, '(2D6+4)')).toHaveCount(1, { timeout: 15000 });
  });

  /** Three monsters with one palette among them stand as one, and roll as one of them or as all. */
  test('stand as one for monsters played from the same one, rolled by all of them at once', async ({ page }) => {
    const pane = await openPalette(page, pieceNamed(page, 'モンスターA'));
    await expect(pane.getByTestId('palette-piece')).toContainText('モンスター');
    await expect(pane.getByTestId('palette-piece-count')).toHaveText('×3');

    await pane.getByTestId('palette-crowd-all').click();
    await pane.getByTestId('palette-line').filter({ hasText: '敏捷度判定' }).getByTestId('palette-line-send').click();

    for (const mark of ['A', 'B', 'C']) {
      await expect(said(page, `<BCDice：モンスター${mark}>`)).toHaveCount(1, { timeout: 15000 });
    }
  });

  test('are let out into a window of their own, said from there in the box of the chat, and put back', async ({
    page,
  }) => {
    const pane = await openPalette(page, pieceNamed(page, 'キャラクターA'));

    await pane.getByTestId('chat-palette-let-out').click();

    const apart = page.locator('chat-palette');
    await expect(apart).toBeVisible({ timeout: 10000 });
    await expect(pane).toHaveCount(0);
    await expect(apart.locator('chat-input')).toHaveCount(0);
    await apart.getByTestId('chat-palette-list').getByText('敏捷度判定').click();
    await expect(page.locator('chat-window').getByTestId('chat-input-lent-line')).toContainText('キャラクターA');
    await page.keyboard.press('Enter');
    await expect(said(page, '<BCDice：キャラクターA>').first()).toBeVisible({ timeout: 15000 });

    // Another piece's palette, got out from its menu, stands where the reader keeps them.
    await sendMenuEvent(pieceNamed(page, 'モンスターA'));
    await page.locator('context-menu').getByText('チャットパレットを表示').click();
    await expect(apart.getByTestId('palette-piece')).toHaveCount(2);
    await expect(pane).toHaveCount(0);

    await apart.getByTestId('palette-more').click();
    await page.locator('context-menu').getByText('チャットに戻す').click();
    await expect(apart).toHaveCount(0);
    await expect(pane.getByTestId('palette-piece')).toHaveCount(2);
  });
});

test.describe('the palettes of a chat docked at the side', () => {
  /**
   * The music and the chat docked in one column, which leaves a log nothing to spare: the player folds to a
   * row, and the palettes stand under the table, the log as high as it was.
   */
  test('stand under the table, the log no lower for them nor for the player in its column', async ({ page }) => {
    await showMiniPlayer(page);
    await waitAppReady(page);
    const window = page.locator('chat-window').first();
    const log = window.getByTestId('chat-log-scroll');
    for (const line of ['長い語り'.repeat(60), '続く語り'.repeat(60), '列に入れる前の最後の行']) {
      await chatInput(window).fill(line);
      await chatInput(window).press('Enter');
      await expect(said(page, line.slice(0, 40)).last()).toBeInViewport();
    }
    const dock = async (grip: Locator) => {
      await sendMenuEvent(grip);
      await page.locator('context-menu').getByText('右にドッキング', { exact: true }).click();
    };
    await dock(page.locator('[data-testid="ui-panel"]', { has: window }).getByTestId('panel-titlebar'));
    await dock(page.locator('mini-jukebox').getByText('曲がまだありません'));
    await expect(page.getByTestId('mini-jukebox-brief')).toBeVisible();
    const height = (await log.boundingBox())!.height;
    expect(height).toBeGreaterThan(page.viewportSize()!.height * 0.6);
    // Broken anew at the width of the column, and at one go, the log still stands at its newest line.
    await expect(said(page, '列に入れる前の最後の行')).toBeInViewport();

    await sendMenuEvent(pieceNamed(page, 'キャラクターA'));
    await page.locator('context-menu').getByText('チャットパレットを表示').click();

    const strip = page.getByTestId('chat-palette-strip');
    await expect(strip).toBeVisible({ timeout: 10000 });
    expect((await log.boundingBox())!.height).toBe(height);
    const table = (await page.locator('#app-table-layer').boundingBox())!;
    expect(table.y + table.height).toBeLessThanOrEqual((await strip.boundingBox())!.y);

    // Its columns stand still: sized by the room their scrollbar leaves, they brought it and sent it away by turns.
    const places = await strip.getByTestId('chat-palette-list').evaluate(async (list) => {
      const seen = new Set<string>();
      for (let frame = 0; frame < 20; frame++) {
        await new Promise((drawn) => requestAnimationFrame(drawn));
        seen.add([...list.children].map((line) => Math.round(line.getBoundingClientRect().x)).join());
      }
      return seen.size;
    });
    expect(places).toBe(1);

    await strip.getByText('敏捷度判定').click();
    await expect(window.getByTestId('chat-input-lent-line')).toContainText('キャラクターA');
    await page.keyboard.press('Enter');
    await expect(said(page, '<BCDice：キャラクターA>').first()).toBeVisible({ timeout: 15000 });

    await strip.getByTestId('chat-palette-strip-close').click();
    await expect(strip).toHaveCount(0);
  });
});

test.describe('the palette of a piece in the chat window', () => {
  let pane: Locator;

  test.beforeEach(async ({ page }) => {
    await waitAppReady(page);
    await createCharacter(page);
    pane = await openPalette(page);
  });

  test('switches among the portraits of a piece with several once it is spoken as, reading their names', async ({
    page,
  }) => {
    await sendMenuEvent(page.locator('game-character').first());
    await page.locator('context-menu').getByText('詳細を表示').click();
    const sheet = page.locator('game-character-sheet');
    await expect(sheet).toBeVisible({ timeout: 10000 });
    const add = sheet.locator('button[title="立ち絵を追加"]');
    for (const pick of [1, 2]) {
      await add.click();
      await page.locator('modal img').nth(pick).click();
    }
    const thumbs = add.locator('xpath=..').locator('> div');
    await expect(thumbs).toHaveCount(3);
    for (const [index, name] of ['通常', '怒り', 'ひらめき'].entries()) {
      await thumbs.nth(index).click();
      await expect(thumbs.nth(index).getByText('person_pin')).toBeVisible();
      const nameInput = sheet.getByPlaceholder(/立ち絵名/);
      await nameInput.fill(name);
      await nameInput.press('Enter');
      await expect(thumbs.nth(index)).toHaveAttribute('title', name);
    }

    // The sheet opens over the chat window, so it is put away for the piece to be spoken as there.
    await page.locator('[data-testid="ui-panel"]', { has: sheet }).getByTestId('panel-close').dispatchEvent('click');
    await expect(sheet).toBeHidden();
    const window = page.locator('chat-window').first();
    const speaking = pane.getByTestId('palette-crowd-member').and(page.locator('[aria-pressed="true"]'));
    const piece = (await speaking.getAttribute('title'))!;
    await window.getByTestId('chat-palette-toggle').click();
    await window.locator('ng-select[name="send-from"]').click();
    await page.locator('ng-dropdown-panel').getByText(piece, { exact: true }).first().click();
    const picker = window.locator('portrait-picker');
    const label = picker.locator('button[aria-haspopup="listbox"]');
    await expect(label).toHaveText('通常');
    // A four-character name has room to be read without being cut short.
    expect((await label.boundingBox())!.width).toBeGreaterThanOrEqual(40);

    await picker.getByRole('button', { name: '次の立ち絵' }).click();
    await expect(label).toHaveText('怒り');

    await label.click();
    await window.locator('[popover]').getByRole('option', { name: 'ひらめき' }).click();
    await expect(label).toHaveText('ひらめき');
  });

  test('finds a line from a word of it, and takes the one picked by key into the box', async ({ page }) => {
    await writePalette(page, pane, '◆戦闘\n2d6+1 斬りつける\n◆探索\n2d6+3 聞き耳を立てる');

    // The whole of it is in sight, with nowhere to jump to: the search stands where the names of the headings would.
    await expect(pane.getByTestId('palette-heading-chip')).toHaveCount(0);
    const search = pane.getByTestId('palette-search');
    await search.fill('聞き耳');
    await expect(pane.getByTestId('palette-search-results')).toContainText('聞き耳を立てる2d6+3');
    await search.press('Enter');

    await expectChatText(chatInput(page.locator('chat-window')).first(), '2d6+3 聞き耳を立てる');
  });

  /**
   * A line of two lines or one longer than the box grows the box, which must not move the list: the
   * second press of two on a line has to land on the line the first one did.
   */
  test('holds the list still as a line of two lines or one longer than the box is picked into it', async ({ page }) => {
    const long = `長い行${'あ'.repeat(90)}`;
    await writePalette(page, pane, `2d6 攻撃\\n命中したら追加\n2d6+2 回避\n${long}`);

    const list = pane.getByTestId('chat-palette-list');
    const under = list.getByText('回避');
    await expect(under).toBeVisible();
    const before = (await under.boundingBox())!.y;
    const input = chatInput(page.locator('chat-window')).first();
    for (const [picked, text] of [
      [list.getByText('攻撃'), '2d6 攻撃\n命中したら追加'],
      [list.getByText('長い行'), long],
    ] as const) {
      await picked.click();
      await expectChatText(input, text);
      expect(Math.abs((await under.boundingBox())!.y - before)).toBeLessThan(1);
    }

    // Typed over several lines, the box grows as well, and gives its height back once the line is sent.
    await clickIntoEditor(input);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(`打った行${'い'.repeat(300)}`);
    expect(Math.abs((await under.boundingBox())!.y - before)).toBeLessThan(1);
    await pressTwice(under);
    await expect(said(page, '(2D6+2)')).toHaveCount(1, { timeout: 15000 });
    expect(Math.abs((await under.boundingBox())!.y - before)).toBeLessThan(1);
  });

  test('keeps the height the box was given by its corner as a line is picked into it and sent', async ({ page }) => {
    await writePalette(page, pane, '2d6+2 回避\n2d6+1 命中');
    const box = page.locator('chat-window [data-chat-input-box]').first();
    const rect = (await box.boundingBox())!;
    await page.mouse.move(rect.x + rect.width - 4, rect.y + rect.height - 4);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width - 4, rect.y + rect.height + 76, { steps: 8 });
    await page.mouse.up();
    const sized = (await box.boundingBox())!.height;
    expect(sized).toBeGreaterThan(rect.height + 40);

    await pressTwice(pane.getByTestId('chat-palette-list').getByText('回避'));
    await expect(said(page, '(2D6+2)')).toHaveCount(1, { timeout: 15000 });
    expect(Math.abs((await box.boundingBox())!.height - sized)).toBeLessThan(2);
  });

  /**
   * A palette some of whose lines hold `{目標値}` keeps the room of the bar telling what it comes to
   * from the start, so the first press of two on such a line moves nothing under the pointer.
   */
  test('sends a line holding {目標値} on a double click, the list holding still as the bar fills', async ({ page }) => {
    await writePalette(page, pane, '2d6+1 命中\n2d6>={目標値} 抵抗\n2d6+2 回避');
    const window = page.locator('chat-window').first();
    await expect(window.getByTestId('chat-input-target-number-idle')).toBeVisible();

    // With nothing rolled yet the line is found wanting, and the mark saying so takes no more room.
    const line = pane.getByTestId('chat-palette-list').getByText('抵抗');
    const before = (await line.boundingBox())!.y;
    await line.click();
    await expect(window.getByTestId('chat-input-findings')).toBeVisible({ timeout: 5000 });
    expect(Math.abs((await line.boundingBox())!.y - before)).toBeLessThan(1);
    await window.getByTestId('chat-input-lent-line-away').click();

    // The reader rolls as themselves the number the piece has to beat.
    await window.getByTestId('chat-input-speaker').click();
    await window.getByTestId('chat-pick-list-row').filter({ hasText: 'プレイヤー' }).first().click();
    const input = chatInput(window);
    await input.fill('2d6+8 火球');
    await input.press('Enter');
    await expectChatText(input, '');
    const fireball = said(page, '(2D6+8)');
    await expect(fireball).toHaveCount(1, { timeout: 15000 });
    const text = (await fireball.getByTestId('chat-message-text').innerText()).trim();
    const total = text
      .split('→')
      .map((step) => step.trim())
      .filter((step) => /^-?\d+$/.test(step))
      .at(-1);

    await pressTwice(line);
    await expect(said(page, `(2D6>=${total})`)).toHaveCount(1, { timeout: 15000 });
    expect(Math.abs((await line.boundingBox())!.y - before)).toBeLessThan(1);
  });

  /**
   * A game master with a palette of long commands under many tabs lists it close together: every tab is in
   * sight, more of the lines are, and a line cut short still goes out whole at two presses.
   */
  test('show more of a palette of long commands listed close together, every tab of it in sight', async ({ page }) => {
    await becomeGm(page);
    const pane = await openPalette(page, pieceNamed(page, 'キャラクターB'));
    const checks = ['器用', '敏捷', '筋力', '知力', '生命', '精神'];
    const tabs = ['基本', '今だけ使う', '探索', '知識', '戦闘', '補助', '練技', '能動', '受動', '属性', '回復'];
    const lines = checks.map(
      (name) => `2d6+{敏捷度}+{器用度}=>　\\n【${name}判定】　この行動に使う長い説明をここに書いておく`
    );
    await writePalette(
      page,
      pane,
      [...tabs.flatMap((tab, at) => [`◆◆${tab}`, ...(at === 0 ? lines : ['1d100'])])].join('\n')
    );
    const inSight = (testId: string) =>
      pane.evaluate((el, id) => {
        const list = el.querySelector(
          id === 'palette-tab' ? '[data-testid=palette-tabs]' : '[data-testid=chat-palette-list]'
        )!;
        const room = list.getBoundingClientRect();
        return [...el.querySelectorAll(`[data-testid=${id}]`)].filter((one) => {
          const box = one.getBoundingClientRect();
          return box.right <= room.right + 1 && box.bottom <= room.bottom + 1;
        }).length;
      }, testId);
    expect(await inSight('palette-tab')).toBe(tabs.length);
    await pane.getByTestId('palette-tab').first().click();
    await expect(pane.getByTestId('palette-line')).toHaveCount(checks.length);
    const before = await inSight('palette-line');

    await pane.getByTestId('palette-look').click();
    await pane.getByTestId('palette-layout-dense').click();
    await page.keyboard.press('Escape');
    await expect.poll(() => inSight('palette-line')).toBeGreaterThan(before + 2);
    expect(await inSight('palette-tab')).toBe(tabs.length);

    await pressTwice(pane.getByTestId('palette-line-name').filter({ hasText: '知力判定' }));
    await expect(said(page, '【知力判定】').first()).toContainText('長い説明をここに書いておく', { timeout: 15000 });
  });
});
