import { expect, Locator, Page } from '@playwright/test';

import { clockHeld, type FabGroup, MENU_GROUP_OF, noteClockHeld, waitAppReady } from '../helpers';

export { becomeGm, closePanels } from '../helpers';

/** What the graphics card refused to draw on each page made ready for shots, as the page logged it. */
const refused = new WeakMap<Page, string[]>();

/**
 * Whether a message the page logged says something was not drawn as it was asked to be: the graphics card
 * refused it, as a shader asking for more than the card lets it have, which leaves out everything drawn with
 * that shader, or its material could not be put together (`THREE.TSL`), for which a plain one is drawn in its
 * place without a word on the page. Either way the shot would be of something else.
 */
function isRefusal(text: string): boolean {
  return /GPUValidationError|pipeline creation failed|Shader Error|exceeds the maximum|THREE\.TSL:/i.test(text);
}

export async function prepare(page: Page) {
  const refusals: string[] = [];
  refused.set(page, refusals);
  page.on('console', (message) => {
    if (message.type() === 'error' && isRefusal(message.text())) refusals.push(message.text());
  });
  await page.addInitScript(() => {
    let seed = 0x2f6e2b1;
    Object.assign(window, {
      reseedRandom: (next: number) => {
        seed = next;
      },
    });
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = seed ^ (seed >>> 15);
      t = Math.imul(t, 1 | t);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    crypto.randomUUID = () =>
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      }) as `${string}-${string}-${string}-${string}-${string}`;
    localStorage.setItem('ui-theme', 'light');
    localStorage.setItem('ui-motion', 'on');
    localStorage.setItem(
      'ui-widgets',
      JSON.stringify({ gameClock: false, placeDock: false, miniPlayer: false, seatView: false, review: 1 })
    );
    localStorage.setItem('ui-feature-guide-seen', 'seen');
    localStorage.setItem('ui-toolbar-scene', JSON.stringify({ scene: 'all', follows: false }));
    localStorage.setItem('ui-menu-state', JSON.stringify({ open: true, narrow: true, pinned: false }));
    localStorage.removeItem('ui-widget-layout');
  });
  await waitAppReady(page);
  await drawWhileClockHeld(page);
  await expect(page.locator('#app-loading')).toHaveCount(0, { timeout: 30_000 });
  await page.addStyleTag({ content: NO_RESTORE_OFFER });
  await page.addStyleTag({ content: NO_TRANSITIONS });
  await page.addStyleTag({ content: NO_MESSAGE_TIMES });
}

/**
 * Has the canvas build what drawing a new kind of thing asks of the graphics card on the frame that
 * draws it, as it did before it learnt to ready the card first: readying yields to the frames of a
 * clock the shots hold, and a scene drawn meanwhile leaves out what is still being readied. What is
 * being readied as the page opens is waited for here, while the clock still runs.
 */
async function drawWhileClockHeld(page: Page) {
  await expect.poll(() => page.evaluate(() => !!window.__axeTable), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => window.__axeTable?.readyBeforeDrawing(false));
  await drawCanvasThrough(page);
}

/**
 * Keeps the offer to restore a table kept in this browser off the shots. The page keeps the table
 * in the browser a little while after it changes, and the offer comes up once it has, at a moment
 * set by how fast the run goes.
 */
const NO_RESTORE_OFFER = 'room-restore-banner { display: none !important; }';

/**
 * Keeps the time a chat message was sent off the shots, leaving the room it takes. What the room
 * says as it opens is sent before the shots hold the clock, so it is stamped with the day the run
 * is made.
 */
const NO_MESSAGE_TIMES = '.msg-timestamp { visibility: hidden !important; }';

/**
 * Has every change of style take effect at once on a table drawn on a canvas. The canvas draws a
 * piece the page lays out from a picture of it taken as the page lays it out, and a transition runs
 * on real time, so a picture taken partway through one would catch it at a different stage each run.
 */
const NO_TRANSITIONS =
  '*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; }';

/**
 * Starts the page's randomness over from a seed. Every change to a synced object draws on it, so
 * the numbers a scene comes to otherwise shift with whatever else the page did beforehand.
 */
export async function reseedRandom(page: Page, seed = 0x2f6e2b1) {
  await page.evaluate((next) => {
    (window as unknown as { reseedRandom(seed: number): void }).reseedRandom(next);
  }, seed);
}

/**
 * Clicks an element in the same moment as the page's randomness is started over from a seed, with no
 * frame between, once it can be clicked: a scene drawn on a canvas takes numbers from it as it makes
 * its parts afresh, so a frame drawn in between, as one waited for before a click, would shift what
 * the click draws on it, such as the identifier of what it makes.
 */
export async function clickSeeded(target: Locator, seed = 0x2f6e2b1) {
  await expect(target).toBeEnabled();
  await target.evaluate((element, next) => {
    (window as unknown as { reseedRandom(seed: number): void }).reseedRandom(next);
    (element as HTMLElement).click();
  }, seed);
}

/**
 * Presses a button with the browser's source of chance, the one a game of chance throws its dice
 * from, giving these bytes for that press alone.
 */
export async function pressWithChance(page: Page, button: Locator, bytes: readonly number[]) {
  await page.evaluate((given) => {
    const real = crypto.getRandomValues.bind(crypto);
    Object.assign(window, { realRandomValues: real });
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(array: T): T => {
      if (array instanceof Uint8Array) given.forEach((byte, i) => (array[i] = byte));
      return array;
    }) as typeof crypto.getRandomValues;
  }, bytes);
  await button.click();
  await page.evaluate(() => {
    crypto.getRandomValues = (
      window as unknown as { realRandomValues: typeof crypto.getRandomValues }
    ).realRandomValues;
  });
}

/**
 * Waits until a minigame's scene has drawn and its picture holds from one look to the next, which is
 * when what it plays has come to rest. The canvas is not read: the scene keeps nothing of a frame once
 * it has been shown.
 */
export async function sceneAtRest(page: Page, stage: Locator) {
  let last: Buffer | null = null;
  await expect
    .poll(
      async () => {
        if ((await stage.getAttribute('data-drawn')) !== 'true') return false;
        const box = await stage.boundingBox();
        if (!box) return false;
        const shot = await page.screenshot({ clip: box });
        const still = last !== null && shot.equals(last);
        last = shot;
        return still;
      },
      { timeout: 45_000, intervals: [500] }
    )
    .toBe(true);
}

/**
 * Waits for the chat box to be the editor. The plain box is drawn first and put away once the
 * editor has been fetched, and a line filled in as the two change places is lost.
 */
export async function waitChatEditor(page: Page) {
  await expect(page.locator('chat-window [data-chat-input-mode="rich"]')).toBeVisible({ timeout: 10000 });
}

const CLOCK_ORIGIN = new Date('2026-09-03T00:00:00Z');
const FROZEN_AT_MS = 2000;

/**
 * How many of the handles things on the table bring out are out only because the pointer has just left
 * the thing, waiting a moment to go: a piece's or a light's handles, and the frame that turns a die, a
 * note, a block or a board.
 */
function handlesLeftBehind(page: Page): Promise<number> {
  return page.evaluate(() => {
    const handles = [...document.querySelectorAll('[data-handles-out]')].filter((out) => !out.matches(':hover'));
    const frames = [...document.querySelectorAll('[data-testid="turn-frame"]')].filter((frame) => {
      const host = frame.closest('turn-frame');
      const owner = host?.closest('[data-hud-box]') ?? host?.parentElement;
      return !owner?.matches(':hover');
    });
    return handles.length + frames.length;
  });
}

/**
 * Stops the page's clock at a moment of its own. A table drawn on a canvas then draws what moves by
 * itself only as a shot is taken, at the moment the clock stands at, rather than the whole scene
 * again for every frame the clock is run through.
 *
 * Handles the pointer has just left are let go first, on the page's own clock: the wait before they
 * go runs on that clock, but the page draws them gone on the clock held from then on, which nothing
 * runs once the shot is taken, so they would be shot out.
 */
export async function freeze(page: Page) {
  await expect.poll(() => handlesLeftBehind(page), { message: 'the handles of things the pointer has left' }).toBe(0);
  await page.clock.install({ time: CLOCK_ORIGIN });
  await page.clock.pauseAt(CLOCK_ORIGIN.getTime() + 1000);
  const drift = await page.evaluate(() => performance.now());
  await page.clock.runFor(Math.max(0, Math.round(FROZEN_AT_MS - drift)));
  await page.evaluate(() => window.__axeTable?.holdMotion(true));
  noteClockHeld(page);
}

export async function settle(page: Page, ms = 40) {
  await page.clock.runFor(ms);
}

/**
 * Waits for every piece on the table to come to rest from what it does by itself, as a character
 * hops in when it is made: with the clock held, by running it on a little at a time. The clock
 * decides what is shot, so the wait is long enough for a page that draws each step slowly, as
 * WebGPU does on a busy machine.
 */
export async function untilStill(page: Page) {
  await expect
    .poll(
      async () => {
        const moving = await page.evaluate(() => {
          const hooks = window.__axeTable;
          return [...document.querySelectorAll('[data-object-id]')].some((element) =>
            hooks?.moving(element.getAttribute('data-object-id') ?? '')
          );
        });
        if (moving && clockHeld(page)) await page.clock.runFor(50);
        return moving;
      },
      { timeout: 45_000, intervals: [50] }
    )
    .toBe(false);
}

/**
 * Waits for a part of the page loaded on demand, such as a panel, to come in and be drawn, which
 * shows as `arrived` being on the page. The clock is held and the page draws only as it is run, so
 * a part that comes in late on a busy machine is drawn by running what has fallen due, again and
 * again, without moving the clock on: the scene is shot at the same moment however long it took.
 */
export async function settleLazy(page: Page, arrived: Locator) {
  await page.waitForTimeout(400);
  await page.clock.runFor(40);
  await expect
    .poll(
      async () => {
        if ((await arrived.count()) > 0) return true;
        await page.clock.runFor(0);
        return false;
      },
      { timeout: 20_000, intervals: [100] }
    )
    .toBe(true);
}

/**
 * Opens a small menu of the menu's drawer with the clock held, opening the drawer first where taking
 * a seat or anything else has shut it: the page draws only as the clock is run, so each press is
 * followed by a little of it. Returns the small menu.
 */
export async function openMenuGroup(page: Page, group: FabGroup): Promise<Locator> {
  const toggle = page.getByTestId('fab-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
    await settle(page);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
  const menu = page.getByTestId(`fab-submenu-${group}`);
  if (!(await menu.isVisible())) {
    await page.getByTestId(`fab-entry-${group}`).click();
    await settle(page);
  }
  await expect(menu).toBeVisible();
  return menu;
}

export async function rightClickTable(page: Page, position: { x: number; y: number }): Promise<Locator> {
  await page.locator('#app-table-layer').click({ button: 'right', position });
  await settle(page);
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 7000 });
  return menu;
}

/**
 * An entry of an open context menu, brought into view with the clock held: where it stands on the
 * menu's first level, or in the group it is gathered in, opened on the way.
 */
export async function menuEntry(page: Page, menu: Locator, text: string): Promise<Locator> {
  const entry = menu.getByText(text, { exact: true }).first();
  const group = MENU_GROUP_OF[text];
  if (group && !(await entry.isVisible())) {
    await menu.getByText(group, { exact: true }).first().hover({ force: true });
    await settle(page, 400);
  }
  return entry;
}

/**
 * Rests the pointer on an entry of an open context menu. An entry is pointed at without Playwright
 * waiting for it to stand still over two frames of the page: with the clock held nothing on the menu
 * moves, and pages drawing through WebGPU in software beside one another may draw no frame for half
 * a minute, which left an entry that stood still waiting for one.
 */
export async function hoverMenu(page: Page, menu: Locator, text: string) {
  await (await menuEntry(page, menu, text)).hover({ force: true });
  await settle(page, 400);
}

/**
 * Chooses an entry of an open context menu by clicks sent to the page, its group's first, and moves
 * no pointer: where the scene shot after it shows no menu, a pointer moved over a page drawing no
 * frame waits on that page for as long as it draws none.
 */
export async function pressMenu(page: Page, menu: Locator, text: string) {
  const entry = menu.getByText(text, { exact: true }).first();
  const group = MENU_GROUP_OF[text];
  if (group && !(await entry.isVisible())) {
    await menu.getByText(group, { exact: true }).first().dispatchEvent('click');
    await settle(page, 400);
  }
  await entry.dispatchEvent('click');
}

/** Chooses an entry of an open context menu, pressed as {@link hoverMenu} points at one. */
export async function chooseMenu(page: Page, menu: Locator, text: string) {
  await (await menuEntry(page, menu, text)).click({ force: true });
  await settle(page);
}

export async function closeModal(page: Page) {
  await page.locator('modal button', { hasText: 'close' }).first().dispatchEvent('click');
  await settle(page);
  await expect(page.locator('modal')).toHaveCount(0);
}

/**
 * Where a right click lands on the bare board, clear of the sample room's pieces and the marks over
 * them, on the right of the board.
 */
export const BARE_BOARD_AT = { x: 1120, y: 380 };

export async function openTableSetting(page: Page) {
  const menu = await rightClickTable(page, BARE_BOARD_AT);
  await chooseMenu(page, menu, 'テーブル設定');
  await settleLazy(page, page.locator('modal select[name="tableGridType"]'));
  await expect(page.locator('modal select[name="tableGridType"]')).toBeVisible();
}

/** Turns the table to flat-topped hexes from the table settings. */
export async function useHexGrid(page: Page) {
  await openTableSetting(page);
  await page.locator('modal select[name="tableGridType"]').selectOption('1');
  await settle(page);
  await closeModal(page);
}

async function holdAnimationsAt(page: Page, ms: number) {
  await page.evaluate((at) => {
    for (const animation of document.getAnimations()) {
      const endTime = animation.effect?.getComputedTiming().endTime;
      if (typeof endTime === 'number' && Number.isFinite(endTime)) {
        animation.finish();
        continue;
      }
      animation.pause();
      animation.currentTime = at;
    }
  }, ms);
}

/**
 * Has the table drawn on a canvas draw through what it was told, with the marks over its pieces laid
 * where it draws them: before a shot, or before where a piece stands on the page is read. The
 * pictures the page takes of pieces for it, and what it loads, arrive on real time, while each frame
 * they need comes only as a held clock moves on: so what has fallen due is run, and the frame waited
 * for is drawn at once, again and again, without moving the clock on. Then the graphics card is waited
 * on: through WebGPU it builds what is new to it only after the page has handed the frame over, and
 * the screen, a picture of it and a pointer moved over it all wait until it has.
 */
export async function drawCanvasThrough(page: Page) {
  await expect
    .poll(
      async () => {
        if (clockHeld(page)) await page.clock.runFor(0);
        return page.evaluate(() => {
          const table = window.__axeTable;
          if (!table || table.drawDueNow()) return [];
          const busy = table.busy();
          return busy.length > 0 ? busy : ['nothing it names'];
        });
      },
      { message: 'what the canvas still waits for before it shows all it was told', timeout: 30_000, intervals: [50] }
    )
    .toEqual([]);
  await page.evaluate(() => window.__axeTable?.whenDrawn());
}

/** What a canvas of the page shows, summed up (see `canvasPrint`). */
export interface CanvasPrint {
  /** The red, the green and the blue at the middle of the canvas, added up: 0 while it is black there. */
  readonly middle: number;
  /** A hash of the alpha and the blue of every fifth pixel, which changes with whatever is drawn. */
  readonly hash: number;
  /** How many of those pixels are all but opaque. */
  readonly opaque: number;
}

/**
 * Sums up what a canvas of the page shows, read from a copy of it: the canvas itself is never read
 * back. Chrome takes a 2D canvas read back from again and again off the graphics card and draws it
 * on the processor from then on, which sets its letters and edges a little apart; a shot of a
 * canvas read while it was waited for would then hang on how many times it was read, which is on
 * how long the wait took. Answers null for a canvas not laid out yet.
 */
export function canvasPrint(canvas: Locator): Promise<CanvasPrint | null> {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    if (element.width < 2 || element.height < 2) return null;
    const copy = document.createElement('canvas');
    copy.width = element.width;
    copy.height = element.height;
    const context = copy.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(element, 0, 0);
    const data = context.getImageData(0, 0, copy.width, copy.height).data;
    let hash = 0;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4 * 5) {
      hash = (hash * 31 + data[i] + data[i - 1]) | 0;
      if (data[i] > 250) opaque++;
    }
    const middle = (Math.floor(copy.height / 2) * copy.width + Math.floor(copy.width / 2)) * 4;
    return { middle: data[middle] + data[middle + 1] + data[middle + 2], hash, opaque };
  });
}

/**
 * Holds what moves by itself on the canvas, as water and whatever turns, where it stands at one
 * moment, however long the page took to get to the picture.
 */
export async function holdSceneAt(page: Page, timeMs: number) {
  await page.evaluate((at) => window.__axeTable?.holdSceneAt(at), timeMs);
}

/**
 * Holds the flickering lights of a table drawn on a canvas as they are at a moment, for a scene
 * whose clock stands at a different moment each run by the time it is shot.
 */
export async function holdFlicker(page: Page, timeMs: number) {
  await page.evaluate((at) => window.__axeTable?.holdFlicker(at), timeMs);
}

/** How long a shot may take: a table drawn on a canvas in software takes seconds to bring to the screen. */
const SHOT_TIMEOUT_MS = 30_000;

/**
 * How long the handles a thing on the table brings out stay once the pointer has left the thing, with
 * a little over the 600ms they wait: the frame that turns a die, a note, a block or a board, a piece's
 * ring and knobs, a light's handle. A clock held for the shots never lets that pass, so handles
 * brought out by the pointer last resting over a thing would be shot with the thing.
 */
const HANDLES_STAY_MS = 700;

/**
 * How long a piece's detail stays up once the pointer has left the piece, with a little over the
 * 400ms the detail waits before it closes.
 */
const DETAIL_STAYS_MS = 500;

/**
 * Lets pass the while that what the pointer brought out stays once the pointer has gone, the handles
 * of a thing on the table and a piece's detail, so that a shot holds neither: the pointer is left
 * wherever a scene's last press or menu entry was, over a piece as often as not, and a clock held for
 * the shots never lets that while pass by itself.
 */
async function letGoOfWhatThePointerLeft(page: Page) {
  const detail = page.locator('overview-panel');
  const handlesOut = page.locator('[data-handles-out]');
  const handles = page.locator('[data-testid="turn-frame"], [data-handles-out]');
  const handlesStay = (await handles.count()) > 0 ? HANDLES_STAY_MS : 0;
  const detailStays = (await detail.count()) > 0 ? DETAIL_STAYS_MS : 0;
  const stays = Math.max(handlesStay, detailStays);
  if (clockHeld(page) && stays > 0) await page.clock.runFor(stays);
  await expect(detail, 'the detail of a piece the pointer was left over').toHaveCount(0);
  await expect(handlesOut, 'the handles of a thing the pointer was left over').toHaveCount(0);
}

/**
 * Holds the pieces playing a move on a canvas as far into it as the page's own animations are held
 * for a shot: a move starts whenever what it plays for arrives, which a held clock does not hold.
 */
async function holdMovesAt(page: Page, ms: number) {
  await page.evaluate((at) => window.__axeTable?.holdMovesAt(at), ms);
}

export interface SnapOptions {
  animationAt?: number;
  /** How long a picture may take to settle; a large 3D board rasterised in software takes seconds per shot. */
  timeout?: number;
  /** The part of the page shot, for a scene that is all the shot is about, as a panel's own picture. */
  clip?: { x: number; y: number; width: number; height: number };
}

export async function snap(page: Page, name: string, options: SnapOptions = {}) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(1279, 799);
  await letGoOfWhatThePointerLeft(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.evaluate(() => window.__axeTable?.chooseLightsAfresh());
  await holdAnimationsAt(page, options.animationAt ?? 0);
  await page.waitForTimeout(100);
  if (clockHeld(page)) await page.clock.runFor(16);
  await holdAnimationsAt(page, options.animationAt ?? 0);
  if (options.animationAt !== undefined) await holdMovesAt(page, options.animationAt);
  await drawCanvasThrough(page);
  expect(refused.get(page) ?? [], 'what was not drawn as it was asked to be').toEqual([]);
  const { animationAt: _at, ...compare } = options;
  await expect(page).toHaveScreenshot(`${name}.png`, { timeout: SHOT_TIMEOUT_MS, ...compare });
}
