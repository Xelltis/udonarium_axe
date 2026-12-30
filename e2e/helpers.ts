import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { expect, Locator, Page, test } from '@playwright/test';

import type { TableTestHooks } from '../src/app/features/tabletop/game-table/table-test-hooks';
import related from './related.json';

declare global {
  /**
   * What the table answers the suite with, read in the page as `window.__axeTable`. The app sets it
   * as the table is made, in a browser driven by automation; a spec that asks before the app is
   * ready waits for it first, as `waitAppReady` does.
   */
  var __axeTable: TableTestHooks;
}

/**
 * Turns off blurring what lies behind an element, where the page is drawn by WebKit.
 *
 * The WebKit that Playwright 1.64 brings (27.2 on Linux) stops drawing frames while some small
 * elements blur what lies behind them, such as the hotbar's page buttons and the novel mode's
 * controls: animations never finish, and an action waits on an element that never settles. The
 * look is checked in Chromium by the visual project; what the WebKit runs check takes no part in
 * the blur. Call it before the page is opened.
 */
export async function avoidWebKitBackdropStall(page: Page): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'webkit') return;
  await page.addInitScript(() => {
    const unblur = () => {
      const style = document.createElement('style');
      style.textContent =
        '*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }';
      (document.head ?? document.documentElement).appendChild(style);
    };
    if (document.documentElement) unblur();
    else document.addEventListener('DOMContentLoaded', unblur, { once: true });
  });
}

/**
 * The box chat lines are typed into: a plain one, or the editor that draws a line as it will look.
 * `fill`, `press` and focus work on either; read what it holds with {@link chatInputText}.
 */
export function chatInput(scope: Page | Locator): Locator {
  return scope.locator('[data-chat-input]');
}

/** What the chat input holds, read the same way whether it is a plain box or the editor. */
export function chatInputText(input: Locator): Promise<string> {
  return input.evaluate((element) => {
    if (element instanceof HTMLTextAreaElement) return element.value;
    const read = (element as HTMLElement & { chatText?: () => string }).chatText;
    return read ? read() : (element.textContent ?? '');
  });
}

/** Waits for the chat input to hold the text. */
export async function expectChatText(input: Locator, text: string): Promise<void> {
  await expect.poll(() => chatInputText(input)).toBe(text);
}

/** What the specs read of the ProseMirror view that Tiptap leaves on an editor's element as `editor`. */
interface EditorOnElement {
  readonly view: {
    readonly state: { readonly selection: { readonly anchor: number; readonly head: number } };
    posAtDOM(node: Node, offset: number): number;
  };
}

/**
 * Clicks into an editor, the chat input's or a palette's, and waits for it to have taken the caret
 * the click put down. The page moves the caret at once and tells the editor of it later: a key the
 * editor answers itself, as select all, that comes before is undone as the editor hears of the
 * click, its selection laid back on the caret, and a Delete after it then deletes nothing. One longer
 * than the room it scrolls in is clicked at a spot told, as its middle may be out of view.
 */
export async function clickIntoEditor(editor: Locator, at?: { x: number; y: number }): Promise<void> {
  await editor.click({ position: at });
  await expect
    .poll(() =>
      editor.evaluate((element) => {
        if (element instanceof HTMLTextAreaElement) return true;
        const view = (element as HTMLElement & { editor?: EditorOnElement }).editor?.view;
        const picked = element.ownerDocument.getSelection();
        if (!view || !picked?.anchorNode || !picked.focusNode || !element.contains(picked.anchorNode)) return false;
        try {
          const { anchor, head } = view.state.selection;
          return (
            anchor === view.posAtDOM(picked.anchorNode, picked.anchorOffset) &&
            head === view.posAtDOM(picked.focusNode, picked.focusOffset)
          );
        } catch {
          return false;
        }
      })
    )
    .toBe(true);
}

/** Empties an editor by its own keys, select all and Delete, once it has taken the caret a click into it put down. */
export async function emptyEditor(page: Page, editor: Locator, at?: { x: number; y: number }): Promise<void> {
  await clickIntoEditor(editor, at);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await expectChatText(editor, '');
}

/**
 * Has the sample room's pieces drawn as the models the app bundles for them, which the suite's
 * server holds back from the projects that draw the table on a canvas (see e2e/serve-dist.mjs).
 * Call before the page is opened.
 */
export async function drawSampleModels(page: Page) {
  await page.context().clearCookies({ name: 'axe-e2e-sample-models' });
}

/**
 * A point of the page where the canvas draws a piece, for a press to take hold of it by or the
 * pointer to rest on it at: the middle of the base it stands on, or where that is hidden, as by a
 * piece in front of it or a standing board, a point of its picture, its lower half before its upper. The table's line of sight picks
 * what a press takes, and a point it picks the piece at is taken only where no panel lies over the
 * table, and once the pointer resting there reaches the piece too, rather than another piece's mark
 * or a card over it. Leaves the pointer on the point.
 */
export async function spotOnPiece(of: Locator): Promise<{ x: number; y: number }> {
  const spot = await findSpotOnPiece(of);
  expect(spot, 'a point the piece takes a press at').not.toBeNull();
  return spot!;
}

/**
 * As {@link spotOnPiece}, answering null where the piece takes a press nowhere as the page stands.
 * `whole` looks at whole pixels alone, which is where the browser puts the right click a press ends
 * in: at the edge of a piece the point the pointer went down at and the whole pixel beside it may
 * land on different pieces.
 */
async function findSpotOnPiece(of: Locator, whole = false): Promise<{ x: number; y: number } | null> {
  const candidates = await of.evaluate((element, whole) => {
    const table = window.__axeTable;
    const id = element.getAttribute('data-object-id');
    const takesIt = (x: number, y: number) =>
      !!table && !!document.elementFromPoint(x, y)?.closest('#app-table-layer') && table.pressedAt(x, y) === id;
    const round = (value: number) => (whole ? Math.round(value) : value);
    const found: { x: number; y: number }[] = [];
    const parts = ['[data-testid="multi-angle-piece-motion-source"]', '[data-part="picture"]'].map((part) =>
      element.querySelector(part)?.getBoundingClientRect()
    );
    const [base, picture] = parts;
    if (!base) return found;
    const middle = { x: round(base.left + base.width / 2), y: round(base.top + base.height / 2) };
    if (takesIt(middle.x, middle.y)) found.push(middle);
    if (!picture) return found;
    const rows = (from: number, to: number) => {
      for (let y = round(from); y < to && found.length < 12; y += 6) {
        for (let x = round(picture.left + 2); x < picture.right && found.length < 12; x += 6) {
          if (takesIt(x, y)) found.push({ x, y });
        }
      }
    };
    rows(picture.top + picture.height / 2, picture.bottom);
    rows(picture.top + 2, picture.top + picture.height / 2);
    return found;
  }, whole);
  for (const spot of candidates) {
    await of.page().mouse.move(spot.x, spot.y);
    const reached = await of.evaluate(
      (element, [x, y]) => document.elementFromPoint(x, y)?.closest('game-character') === element,
      [spot.x, spot.y]
    );
    if (reached) return spot;
  }
  return null;
}

/**
 * A point of the page where a press is handed to a piece of any kind drawn by the table, a card, a
 * die, a block of terrain, a white board (known by the surface it holds): a point that no panel lies over and that the table's line of sight gives
 * to it rather than to something in front of it, looked for in the shapes the piece is picked by
 * and, for a block, which is picked by its own faces, all over the table on the screen, at whole
 * pixels, where the browser puts a click. Waits for
 * there to be one, as a piece just made is not picked until the table has taken it in.
 */
export async function spotOnShape(of: Locator): Promise<{ x: number; y: number }> {
  let spot: { x: number; y: number } | null = null;
  await expect
    .poll(
      async () => {
        spot = await of.evaluate((element) => {
          const table = window.__axeTable;
          const id =
            element.getAttribute('data-object-id') ??
            element.querySelector(':scope [data-surface]')?.getAttribute('data-surface');
          if (!table || !id) return null;
          const takesIt = (x: number, y: number) =>
            !!document.elementFromPoint(x, y)?.closest('#app-table-layer') && table.pressedAt(x, y) === id;
          for (const box of table.pieceBoxesOnPage(id)) {
            for (const fy of [0.5, 0.3, 0.7, 0.15, 0.85]) {
              for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
                const at = { x: Math.round(box.x + box.width * fx), y: Math.round(box.y + box.height * fy) };
                if (takesIt(at.x, at.y)) return at;
              }
            }
          }
          const layer = document.querySelector('#app-table-layer')!.getBoundingClientRect();
          for (let y = Math.round(layer.top) + 6; y < layer.bottom; y += 12) {
            for (let x = Math.round(layer.left) + 6; x < layer.right; x += 12) {
              if (takesIt(x, y)) return { x, y };
            }
          }
          return null;
        });
        return spot;
      },
      { message: 'a point the piece takes a press at', timeout: 10000 }
    )
    .not.toBeNull();
  return spot!;
}

/**
 * Right-clicks a piece on the table with the mouse, at a point where the press is the piece's, which
 * brings up its menu. The pointer is taken off the table first (see `pointerOff`), as a hand reaching
 * for the piece leaves the one it rested on, whose detail may stand over this one. Waits for there to
 * be such a point, as a piece just made is not picked until the table has taken it in, and for a
 * press just made by this to be too old to make a double tap with this one, and leaves the pointer
 * there.
 */
export async function rightClickPiece(piece: Locator): Promise<void> {
  await pointerOff(piece.page());
  const isCharacter = await piece.evaluate((element) => element.tagName === 'GAME-CHARACTER');
  let spot: { x: number; y: number } | null = null;
  if (isCharacter) {
    await expect
      .poll(async () => (spot = await findSpotOnPiece(piece, true)), {
        message: 'a point the piece takes a press at',
        timeout: 10000,
      })
      .not.toBeNull();
  } else {
    spot = await spotOnShape(piece);
  }
  const page = piece.page();
  await page.mouse.move(spot!.x, spot!.y);
  await whenTableIdle(page);
  await rightClickAt(page, spot!);
}

/** Right-clicks a point of the page with the mouse. */
export async function rightClickAt(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.click(at.x, at.y, { button: 'right' });
}

/**
 * Sends a piece the event a right click ends in, with no pointer and no press: for where a mouse
 * cannot be the way in. A scene whose picture is compared must not have the pointer left on the
 * piece, which draws its handles there; a phone opens the menu by a long press, which the table
 * turns into this same event; and a piece wholly under a panel or another piece takes no click.
 * Everywhere else {@link rightClickPiece} presses as a user does.
 */
export async function sendMenuEvent(piece: Locator): Promise<void> {
  await piece.dispatchEvent('contextmenu');
}

/**
 * Gets the palette of a piece out from its menu, and gives back where it stands: in the chat window the
 * room opens with. The piece may stand under that window, where no click reaches it.
 */
export async function openPalette(page: Page, piece = page.locator('game-character').first()): Promise<Locator> {
  await sendMenuEvent(piece);
  await page.locator('context-menu').getByText('チャットパレットを表示').click();
  const pane = page.locator('chat-window chat-palette-pane');
  await expect(pane).toBeVisible({ timeout: 10000 });
  return pane;
}

/** Writes the lines of the palette in view afresh, in its editor. */
export async function writePalette(page: Page, pane: Locator, lines: string): Promise<void> {
  await pane.getByRole('button', { name: '編集', exact: true }).click();
  const editor = pane.locator('[data-chat-palette-editor] .ProseMirror');
  await expect(editor).toBeVisible({ timeout: 10000 });
  await emptyEditor(page, editor, { x: 20, y: 8 });
  await editor.fill(lines);
  await expectChatText(editor, lines);
  await pane.getByRole('button', { name: '確定', exact: true }).click();
  await expect(editor).toHaveCount(0);
}

/**
 * Has the page try to connect as a seat does that is not set to play alone, for a spec about the
 * connection itself: the suite's backend answers nothing, so the seat waits outside any room, failing
 * and trying again. Call before the page is opened.
 */
export async function triesToConnect(page: Page) {
  await page.addInitScript(() => localStorage.removeItem('ui-local-mode'));
}

/**
 * Where each test leaves the lazily loaded parts of the app it asked for, as e2e/related.json names
 * it: `scripts/e2e-related.mjs` reads them from there.
 */
const LOADS_DIR = related.loadsDir;

/** A script the build names after the source it loads as it goes, with the hash of what it holds. */
const LAZY_PART = /\/((?!chunk-)[^/]+)-[A-Za-z0-9_-]{8}\.js$/;

const loadsKept = new WeakSet<object>();

/**
 * Keeps, for the test that is running, the name of each part of the app its browser asks for as it
 * goes: a panel's code is loaded when the panel is first opened, so the names tell which panels and
 * overlays a test went through. `scripts/e2e-related.mjs` picks the specs a change can reach by
 * them. Call before the page is opened.
 */
export function keepLoadedParts(page: Page): void {
  const context = page.context();
  if (loadsKept.has(context)) return;
  loadsKept.add(context);
  const info = test.info();
  const dir = join(LOADS_DIR, info.project.name);
  const kept = join(dir, `${info.testId}.txt`);
  mkdirSync(dir, { recursive: true });
  // What an earlier run left is kept and added to: a run that fails or is stopped part of the way asks
  // for less than the test goes through, and what it leaves alone would tell too little.
  const spec = relative(process.cwd(), info.file).split('\\').join('/');
  // The test's name, by the groups it stands in and its own title, which the picker tells it by: what
  // Playwright files a test under differs from one project to the next.
  const name = `${related.titleMark}${info.titlePath.slice(1).join(related.titleJoint)}`;
  // The mark that the test passed is taken off as it starts again: loads-reporter.ts puts it back once it has.
  const before = existsSync(kept) ? readFileSync(kept, 'utf-8').split('\n').filter(Boolean) : [];
  const parts = before.slice(1).filter((line) => !line.startsWith(related.titleMark) && line !== related.passedMark);
  const seen = new Set<string>(before[0] === spec ? parts : []);
  writeFileSync(kept, [spec, name, ...seen].map((line) => `${line}\n`).join(''));
  context.on('request', (request) => {
    const part = LAZY_PART.exec(new URL(request.url()).pathname)?.[1];
    if (part === undefined || seen.has(part)) return;
    seen.add(part);
    appendFileSync(kept, `${part}\n`);
  });
}

/**
 * How long the page is given to load, and the app and its table to come up after it, in milliseconds.
 *
 * Either takes a second or two on its own, but the suite runs more browsers at once than the machine
 * has cores. A load was seen to take past fifteen seconds with three browsers running the suite in
 * Firefox, and an app that draws its table on a canvas, as the canvas projects do and as every page
 * does once its saved state is wiped, past twenty: its start takes some ten seconds of a core, which
 * the browsers beside it stretch about threefold.
 */
const APP_START_MS = 45_000;

/**
 * Puts the page's clocks in the spec's hands, before the page is opened. Time runs on as it does until
 * the spec holds the clocks with `holdClock`.
 *
 * For what plays for a set time and then goes, as a cut-in: a machine running the suite beside other
 * browsers can take seconds over each step of a spec, and let it play out between two of them.
 */
export async function takeClock(page: Page): Promise<void> {
  await page.clock.install();
}

/**
 * Stops the page's clocks, once `takeClock` has them: no timer, frame or change detection comes until
 * the spec steps the clocks with `stepClock`. They stop a little ahead of where they stand, since they
 * run on while the spec reads them and cannot be stopped at a moment already past.
 */
export async function holdClock(page: Page): Promise<void> {
  await page.clock.pauseAt(await page.evaluate((ahead) => Date.now() + ahead, HOLD_AHEAD_MS));
  noteClockHeld(page);
}

/** How far ahead of where the page's clocks stand they are stopped, in milliseconds. */
const HOLD_AHEAD_MS = 1000;

/** The pages whose clocks a spec holds, by `holdClock` or a visual spec's freeze. */
const heldClocks = new WeakSet<Page>();

/**
 * Notes that the page's clocks are held from now on, for whatever holds them other than `holdClock`.
 * The page then draws only as the spec runs the clocks on, and the helpers that wait for it to draw
 * go on at once rather than wait for a frame that never comes.
 */
export function noteClockHeld(page: Page): void {
  heldClocks.add(page);
}

/** Whether the page's clocks are held, so that it draws only as a spec runs them on. */
export function clockHeld(page: Page): boolean {
  return heldClocks.has(page);
}

/** Runs the held clocks on by one frame: the page draws it, and answers whatever came due in it. */
export async function stepClock(page: Page): Promise<void> {
  await page.clock.runFor(FRAME_MS);
}

/**
 * Steps the held clocks a frame at a time until `check` holds, reading it after each frame: what
 * shows for a few frames only is read at every one of them, however long the machine takes over each.
 * One frame is stepped in each `every` milliseconds at most, so that what comes in its own time, as a
 * model read off the network, comes while little of what plays has passed.
 */
export async function stepClockUntil(
  page: Page,
  check: () => Promise<boolean>,
  { timeout = 30_000, every = 50 }: { timeout?: number; every?: number } = {}
): Promise<void> {
  await expect
    .poll(
      async () => {
        await stepClock(page);
        return check();
      },
      { timeout, intervals: [every] }
    )
    .toBe(true);
}

/** How long one frame is, in milliseconds, as the held clocks are stepped. */
const FRAME_MS = 16;

/**
 * Has the page open with the music player shown, for a spec about it: the suite's browsers hide it
 * with the other widgets the specs are not about (see playwright.config.ts). Call before the page is
 * opened.
 */
export async function showMiniPlayer(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const widgets = JSON.parse(localStorage.getItem('ui-widgets') ?? '{}') as object;
    localStorage.setItem('ui-widgets', JSON.stringify({ ...widgets, miniPlayer: true }));
  });
}

/** Opens the app afresh and waits for it to be ready, with the camera near the board. */
export async function waitAppReady(page: Page) {
  keepLoadedParts(page);
  await avoidWebKitBackdropStall(page);
  await page.goto('/', { timeout: APP_START_MS });
  await whenAppReady(page);
}

/**
 * Waits for the app the page has loaded by itself, as it does once it reloads, to be ready, with the
 * camera near the board, without opening it again: a page opened afresh cuts short what the page
 * loaded was still doing as it started.
 */
export async function whenAppReady(page: Page) {
  await whenStartPanelsOpen(page);
  await lookFromNear(page);
}

/**
 * Waits for the app to have opened the panels it opens as it starts, the chat window among them,
 * whose code arrives when it will: a panel closed before is left, and one closed after may be
 * missed by what closes them.
 */
export async function whenStartPanelsOpen(page: Page): Promise<void> {
  await expect(chatInput(page)).toBeVisible({ timeout: APP_START_MS });
}

/**
 * Puts the table's camera near the board, at the default view's depth and angle, over the middle of
 * the table, where the table opened with a first view that brings the whole of it in: the pieces are
 * handled and measured at the size that view draws them. Then waits for the table to settle: for the
 * pictures the page takes of the pieces, which a piece is drawn and picked by, to be taken, and for
 * what the screen lays over each piece to be put where the table puts it. Until then a piece is
 * found nowhere, its marks and the ring round its feet lie in a corner of the page, and a point
 * picked as bare board may be the piece's once they come. A page with no table, as a screen laid
 * over a stream, is left as it is.
 */
async function lookFromNear(page: Page): Promise<void> {
  if ((await page.locator('game-table').count()) === 0) return;
  await page.waitForFunction(() => !!window.__axeTable, undefined, { timeout: APP_START_MS });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__axeTable.lookFromNear();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
  await page.waitForFunction(() => window.__axeTable.busy().length === 0, undefined, { timeout: APP_START_MS });
  await whenTableIdle(page);
}

/** Waits for the table to draw on a canvas at all: for the canvas to have taken the interface it draws through. */
export async function whenCanvasDraws(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => window.__axeTable?.renderer() ?? null), { timeout: APP_START_MS })
    .not.toBeNull();
}

/**
 * Waits for the table to have drawn everything it was told, with what the screen lays over it put
 * where it is drawn.
 */
export async function whenTableIdle(page: Page): Promise<void> {
  await page.evaluate(() => window.__axeTable.whenIdle());
}

/**
 * Takes the pointer off the table, by default onto the column of the menu at the left edge, where it
 * points at no piece, and waits for the detail of any piece it rested on to be gone, so that nothing
 * of the pointer is left on the screen to cover what is reached for or read next.
 *
 * A detail can be up after the pointer has been moved: it stays a moment once the pointer has left,
 * and a machine running the suite beside other browsers may handle the move only after the wait to
 * open the detail of the piece under the pointer has run out.
 */
export async function pointerOff(page: Page, at: { x: number; y: number } = { x: 5, y: 400 }): Promise<void> {
  await page.mouse.move(at.x, at.y);
  await expect(page.locator('overview-panel')).toHaveCount(0, { timeout: 5000 });
}

/** Takes the pointer off the table with `pointerOff`, and waits for the table to be drawn as it stands. */
export async function idle(page: Page): Promise<void> {
  await pointerOff(page);
  await whenTableIdle(page);
}

/**
 * Waits for the preview of an effect inside the scope to be seen playing what it was given.
 *
 * Making its small stage, and readying the graphics card for an effect it has not drawn before,
 * holds the whole page in a browser that draws in software until the card is ready, the longer the
 * more browsers run beside it: a press or a measure that follows at once can run out of time
 * meanwhile, so an effect held ready is let come into sight in the preview before going on.
 */
export async function effectPreviewPlays(scope: Locator): Promise<void> {
  await expect(scope.getByTestId('effect-preview-stage')).toHaveAttribute('data-playing', 'true', { timeout: 30000 });
}

/** As `idle`, on a table that draws on a canvas, once the canvas draws at all. */
export async function idleOnCanvas(page: Page): Promise<void> {
  await whenCanvasDraws(page);
  await idle(page);
}

/**
 * Holds that nothing happens for a while: runs a check again and again until the time is up, and
 * fails the moment the check does. For what must not come about, which no condition can be waited
 * on for; the time is how long the thing would take to come about if it were going to.
 */
export async function holdsFor(check: () => Promise<void>, ms: number): Promise<void> {
  for (const until = Date.now() + ms; Date.now() < until;) {
    await check();
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await check();
}

/** Waits for every animation and transition running in the page that ends by itself to have ended. */
export async function whenAnimationsEnd(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined))
    )
  );
}

/** Waits for whatever is scrolling in the page to have stopped: for a fifth of a second to pass with nothing scrolled. */
export async function whenScrollStops(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const quiet = () => {
          document.removeEventListener('scroll', heard, true);
          resolve();
        };
        let timer = setTimeout(quiet, 200);
        const heard = () => {
          clearTimeout(timer);
          timer = setTimeout(quiet, 200);
        };
        document.addEventListener('scroll', heard, { capture: true, passive: true });
      })
  );
}

/**
 * The connection panel, opened from the menu where it is not open already: the app opens with it
 * beside the chat on a screen wide enough, but a spec may have put it away since.
 */
export async function connectionPanel(page: Page): Promise<Locator> {
  const panel = page.getByTestId('ui-panel').filter({ has: page.locator('peer-menu') });
  if (!(await panel.isVisible())) {
    await openPanel(page, '接続');
    await closeFabMenu(page);
  }
  await panelAtRest(panel);
  return panel;
}

/**
 * Takes a seat from the connection panel, as the game master, a player or a guest, and puts the panel
 * away again, so it covers nothing of the table the spec goes on to work.
 */
export async function takeSeat(page: Page, role: 'GM' | 'PL' | '見学'): Promise<void> {
  const panel = await connectionPanel(page);
  // Dispatched, as on a low screen the chat stands over the foot of the panel.
  await panel.getByRole('button', { name: new RegExp(`^\\s*${role}\\s*$`) }).dispatchEvent('click');
  await putConnectionPanelAway(page);
}

/**
 * Puts away the connection panel the app opens with on a wide screen, where it stands, for a spec
 * that works the table or lays out the panels from the chat alone.
 */
export async function putConnectionPanelAway(page: Page): Promise<void> {
  const panel = page.getByTestId('ui-panel').filter({ has: page.locator('peer-menu') });
  if (!(await panel.isVisible())) return;
  await panel.getByTestId('panel-close').dispatchEvent('click');
  await expect(panel).toHaveCount(0);
}

/** Takes the GM seat from the connection panel. */
export async function becomeGm(page: Page): Promise<void> {
  await takeSeat(page, 'GM');
  await expect(page.locator('gm-toolbar button').first()).toBeVisible({ timeout: 10000 });
}

/**
 * Presses a floating tool where it is seen, on its own ground rather than on a control of it, and
 * lets go there, as somebody brings forward a tool a panel opened later stands over: the tools and
 * the panels are stacked together, whichever was last pressed or opened in front.
 */
export async function bringForward(tool: Locator): Promise<void> {
  const spot = await tool.evaluate((element) => {
    const box = element.getBoundingClientRect();
    for (let y = box.top + 2; y < box.bottom; y += 4) {
      for (let x = box.left + 2; x < box.right; x += 4) {
        const hit = element.ownerDocument.elementFromPoint(x, y);
        if (hit && element.contains(hit) && !hit.closest('button, input, select, textarea, a')) return { x, y };
      }
    }
    return null;
  });
  expect(spot, 'some of the tool is seen').not.toBeNull();
  const page = tool.page();
  await page.mouse.move(spot!.x, spot!.y);
  await page.mouse.down();
  await page.mouse.up();
}

/** Closes every panel, one at a time from the top, and waits for none to be left. */
export async function closePanels(page: Page): Promise<void> {
  const panels = page.locator('ui-panel');
  for (let round = 0; round < 8 && (await panels.count()) > 0; round++) {
    await panels.first().getByTestId('panel-close').dispatchEvent('click');
  }
  await expect(panels).toHaveCount(0);
}

/** Says a line, or several one after another, in the chat window, each sent before the next is written. */
export async function say(page: Page, lines: string | readonly string[]): Promise<void> {
  const input = chatInput(page).first();
  for (const line of typeof lines === 'string' ? [lines] : lines) {
    await input.fill(line);
    await input.press('Enter');
    await expectChatText(input, '');
  }
}

/**
 * Drags from one point of the page to another with the mouse, by way of the point halfway, running
 * `whileHeld` over the end before letting go.
 */
export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  whileHeld?: () => Promise<void>
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await whileHeld?.();
  await page.mouse.up();
}

/**
 * Drags from one point to another and leaves the pointer off the table, where the card of the piece
 * let go of would cover the next one reached for.
 */
export async function dragAndLeave(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number }
): Promise<void> {
  await drag(page, from, to);
  await pointerOff(page);
}

/**
 * Drags the edge beside the table of what is docked at a side to a point, making the column as wide
 * or the band as high as that leaves it. The edge is taken hold of by its grip, in its middle, as one
 * reaches for it: the button that puts the column or the band away stands on the edge too, beside
 * the grip, and a press there is the button's.
 */
export async function dragDockEdge(
  page: Page,
  side: 'left' | 'right' | 'top' | 'bottom',
  to: { x: number; y: number }
): Promise<void> {
  const edge = page.locator(`[data-testid="panel-dock-edge"][data-side="${side}"]`);
  const grip = (await edge.getByTestId('panel-dock-grip').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

/** Takes a docked panel off its edge from the menu the button on its head opens, as a hand does. */
export async function undockPanel(panel: Locator): Promise<void> {
  await panel.getByTestId('docked-tool-menu').click();
  await panel.page().locator('context-menu').getByText('ドッキング解除', { exact: true }).click();
}

/**
 * Opens the app on a phone and waits for the phone's shell, leaving the panel the app opens with
 * where it is.
 */
export async function waitMobileShell(page: Page): Promise<void> {
  keepLoadedParts(page);
  await page.goto('/', { timeout: APP_START_MS });
  await expect(page.locator('mobile-shell nav')).toBeVisible({ timeout: APP_START_MS });
  await page.waitForFunction(() => !!window.__axeTable, undefined, { timeout: APP_START_MS });
}

/** Opens the app on a phone, waits for the phone's shell and closes the panel the app opens with. */
export async function waitMobileReady(page: Page): Promise<void> {
  await waitMobileShell(page);
  const closeStartupPanel = page.getByTestId('panel-close').last();
  if (await closeStartupPanel.count()) await closeStartupPanel.tap();
}

/**
 * Waits for the page to draw what was last asked of it. The app draws on the frame after an input,
 * so a menu an entry closes stays on the page until then, and a helper that goes by what it sees
 * would take it as open and reach for a button that is about to go. With the clocks held (see
 * `clockHeld`) the page draws only as the spec runs them on, so there is no frame to wait for and
 * nothing closes before the spec runs the clocks, and it goes on at once.
 */
export async function drawnSoFar(page: Page): Promise<void> {
  if (clockHeld(page)) return;
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  );
}

/**
 * Opens the hamburger menu of the top-left FAB, clicking only while it is closed. The data-label
 * items are `pointer-events-none`, so they cannot be chosen until it opens. It goes by the menu as
 * the page has drawn it after what came before (see `drawnSoFar`), as does every helper that opens a
 * small menu of it.
 */
export async function openFabMenu(page: Page) {
  await drawnSoFar(page);
  const fabBtn = page.getByRole('button', { name: /メニューを(開く|閉じる)/ });
  const expanded = await fabBtn.getAttribute('aria-expanded');
  if (expanded !== 'true') {
    await fabBtn.click();
    await expect(fabBtn).toHaveAttribute('aria-expanded', 'true');
  }
}

/** Opens Dungeondry Master mode from the menu, looking out of the first piece it offers, and answers the view. */
export async function openFirstPersonView(page: Page): Promise<Locator> {
  await (await openFabGroup(page, 'table')).getByTestId('fab-entry-firstPersonView').click();
  await page.locator('context-menu').last().locator('li').first().click();
  const view = page.locator('first-person-view');
  await expect(view.locator('[data-piece]').first()).toBeAttached({ timeout: 10000 });
  return view;
}

/**
 * Closes the menu of the top-left FAB, clicking only while it is open. Left open, it keeps the
 * pointer from reaching the panels on the left of the screen.
 */
export async function closeFabMenu(page: Page) {
  await drawnSoFar(page);
  const fabBtn = page.getByRole('button', { name: /メニューを(開く|閉じる)/ });
  if ((await fabBtn.getAttribute('aria-expanded')) === 'true') {
    await fabBtn.click();
    await expect(fabBtn).toHaveAttribute('aria-expanded', 'false');
  }
}

/**
 * The small menus the FAB comes with: テーブル関連, ゲームリソース, メディア, セーブ&ロード,
 * ウィジェット and 表示.
 */
export type FabGroup = 'table' | 'gameResources' | 'media' | 'saveLoad' | 'widgets' | 'display';

/** Opens the FAB and one of its small menus, leaving it open where it already is. Returns the small menu. */
export async function openFabGroup(page: Page, group: FabGroup): Promise<Locator> {
  await openFabMenu(page);
  const menu = page.getByTestId(`fab-submenu-${group}`);
  if (!(await menu.isVisible())) await page.getByTestId(`fab-entry-${group}`).click();
  await expect(menu).toBeVisible();
  return menu;
}

/** Opens the FAB and its small menu 表示, which holds this screen's own display settings. */
export function openSeatDisplay(page: Page): Promise<Locator> {
  return openFabGroup(page, 'display');
}

/** Opens the FAB and its small menu ウィジェット, which shows and hides the widgets. */
export function openSeatWidgets(page: Page): Promise<Locator> {
  return openFabGroup(page, 'widgets');
}

/** Opens the FAB and its small menu セーブ&ロード, which holds saving and loading the room. */
export function openSaveLoad(page: Page): Promise<Locator> {
  return openFabGroup(page, 'saveLoad');
}

/**
 * Opens the FAB and clicks the menu entry with that data-label, and waits for the panel it opens, or
 * what a switch among them brings out (see `TOGGLES`), to come to rest. It replaces the places where earlier tests called `getByText('インベントリ')`
 * and the like.
 */
export async function openPanel(page: Page, dataLabel: string) {
  await openFabMenu(page);
  const group = Object.entries(SUBMENU_LABELS).find(([, labels]) => labels.includes(dataLabel))?.[0];
  if (group) await openFabGroup(page, group as FabGroup);
  const brought = TOGGLES[dataLabel];
  if (brought) {
    await page.locator(`[data-label="${dataLabel}"]`).click();
    await expect(page.locator(brought)).toBeVisible();
    await panelAtRest(page.locator(brought));
    return;
  }
  await openPanelFrom(page, page.locator(`[data-label="${dataLabel}"]`));
}

/** Clicks an entry that opens a panel, and waits for the panel it opens to come to rest. */
export async function openPanelFrom(page: Page, entry: Locator) {
  await page.locator('[data-testid="ui-panel"]').evaluateAll((panels) => {
    for (const panel of panels) panel.setAttribute('data-e2e-opened-before', '');
  });
  await entry.click();
  await panelAtRest(page.locator('[data-testid="ui-panel"]:not([data-e2e-opened-before])').first());
}

/**
 * The FAB entries that turn something on or off rather than open a panel, each with what it brings
 * out on the screen, which is waited for to come to rest as a panel is.
 */
const TOGGLES: Readonly<Record<string, string>> = {
  ノベルモード: 'visual-novel-overlay',
  手札: 'hand-rail .hand-rail',
};

/**
 * Waits for the panel a locator finds, or the panel it lies in, to have flown in and to stand where it
 * stays. A panel opens from smaller and see-through, and while the page is busy it can stand at that
 * start for a while before it moves: its box holds for long enough to be taken as still, and a press
 * there lands where the panel no longer is by the time the button is let go. A panel left floating
 * as another is docked at an edge goes along with the room the floating panels have, a frame after
 * the docked one has its place, at once and without moving there: the panel is taken to stand where
 * it stays once its box is the same two frames running. Where the page's clocks are held, no frame
 * comes by itself, and the frames are run on from here instead (`stepClock`).
 */
export async function panelAtRest(within: Locator) {
  const page = within.page();
  const held = clockHeld(page);
  await within.evaluate(async (element, held) => {
    const panel = element.closest('[data-testid="ui-panel"]') ?? element;
    const ending = panel
      .getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.all(ending.map((animation) => animation.finished.catch(() => undefined)));
    if (held) return;
    let before = '';
    for (let frame = 0; frame < 60; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const box = panel.getBoundingClientRect();
      const now = `${box.x},${box.y},${box.width},${box.height}`;
      if (now === before) return;
      before = now;
    }
  }, held);
  if (!held) return;
  let before = '';
  for (let frame = 0; frame < 60; frame++) {
    await stepClock(page);
    const now = await within.evaluate((element) => {
      const box = (element.closest('[data-testid="ui-panel"]') ?? element).getBoundingClientRect();
      return `${box.x},${box.y},${box.width},${box.height}`;
    });
    if (now === before) return;
    before = now;
  }
}

/**
 * The small windows the FAB entries open, and the entries in each. An entry inside a small window
 * has the window opened before it is pressed.
 */
const SUBMENU_LABELS: Readonly<Partial<Record<FabGroup, readonly string[]>>> = {
  table: ['テーブル設定', 'シーン', 'マップエディター', 'マップ生成', 'ノベルモード'],
  gameResources: [
    'インベントリ',
    '卓上のキャラクター',
    'バフマネージャー',
    '状態異常',
    'ダイス表設定',
    '手札',
    '全員の手札',
    'ミニゲーム',
    'ダンジョン探索',
    'ハンドアウト',
    '進行表',
    '次回の日程',
    '安全の合図',
  ],
  media: ['画像', '3Dモデル', 'ジュークボックス', 'カットイン', 'エフェクト', '戦闘カットイン', 'シナリオテキスト'],
  saveLoad: ['リプレイ', '自分の棚', 'キャンペーン帳', 'シナリオの部品（書き出す・足す）', 'シナリオを探す'],
};

/**
 * Opens the gear (details/summary) at the top right of the chat window and clicks one of the tab
 * settings, dice table settings and chat settings buttons. The buttons inside cannot be hit-tested
 * while the details is closed, so it is always opened first.
 */
export async function openChatSettingsMenuItem(page: Page, itemName: 'タブ設定' | 'ダイス表設定' | 'チャット設定') {
  const summary = page.locator('chat-window summary[title="チャット設定"]');
  await summary.click();
  await page.locator('chat-window details[open] button', { hasText: itemName }).click();
}

/**
 * Gets a tab pill in chat-window (the label tied to a radio button) by its name. The panel title,
 * which reads the chat window followed by the main tab, holds the same words, so the match is exact.
 */
export function chatTabPill(page: Page, name: string): Locator {
  return page.locator('chat-window .chat-tab-pill', { hasText: new RegExp(`^\\s*${name}\\s*`) });
}

/**
 * Where a right click on the table lands on the bare board, as an offset into the table's layer: the
 * first cell, from two cells in from the board's south-east corner and on west and north, that is on
 * the screen with room below it and to its right for what is made there, that picking finds nothing
 * at, nor a thing put out of sight that the master is shown faint there and whose menu a right
 * click on it opens, that the page draws nothing over, neither a piece's marks nor a panel, and that
 * lies clear of the ring round any piece's feet, which takes a press as the piece's own though
 * picking finds the piece standing and not its ring lying on the floor. The sample room's pieces
 * stand in the middle of the board, so on its first table this is the open ground south-east of them.
 */
export async function tableMenuSpot(page: Page): Promise<{ x: number; y: number }> {
  await page.waitForFunction(() => !!window.__axeTable?.sceneBoard(), undefined, { timeout: APP_START_MS });
  const spot = await page.evaluate(() => {
    const hooks = window.__axeTable;
    const board = hooks.sceneBoard()!;
    const layer = document.querySelector('#app-table-layer')!;
    const box = layer.getBoundingClientRect();
    const cell = 50;
    const clearance = 40;
    const feet = [...document.querySelectorAll<HTMLElement>('[data-testid="turn-ring"]')].map((element) =>
      element.getBoundingClientRect()
    );
    const nearFeet = (at: { x: number; y: number }) =>
      feet.some(
        (foot) =>
          at.x > foot.left - clearance &&
          at.x < foot.right + clearance &&
          at.y > foot.top - clearance &&
          at.y < foot.bottom + clearance
      );
    for (let y = board.depthPx - cell * 2.5; y > 0; y -= cell) {
      for (let x = board.widthPx - cell * 2.5; x > 0; x -= cell) {
        const at = hooks.project(x, y, 0);
        if (at && nearFeet(at)) continue;
        if (!at || at.x < box.left + 40 || at.x > box.right - 120 || at.y < box.top + 40 || at.y > box.bottom - 120) {
          continue;
        }
        const bare = [-10, 0, 10].every((dx) =>
          [-10, 0, 10].every((dy) => {
            const front = document.elementFromPoint(at.x + dx, at.y + dy);
            return (
              !!front &&
              layer.contains(front) &&
              !front.closest('[data-object-id], ui-panel') &&
              hooks.pickAt(at.x + dx, at.y + dy) === null &&
              hooks.pressedOrFaintAt(at.x + dx, at.y + dy) === null
            );
          })
        );
        if (bare) return { x: at.x - box.left, y: at.y - box.top };
      }
    }
    return null;
  });
  expect(spot, 'a point of the bare board on the screen').not.toBeNull();
  return spot!;
}

/** Where the middle of a cell of the table is drawn, as an offset into the table's layer. */
export async function cellSpot(page: Page, cellX: number, cellY: number): Promise<{ x: number; y: number }> {
  await page.waitForFunction(() => !!window.__axeTable?.sceneBoard(), undefined, { timeout: APP_START_MS });
  const layer = (await page.locator('#app-table-layer').boundingBox())!;
  const onPage = await page.evaluate(({ x, y }) => window.__axeTable.project(x * 50, y * 50, 0)!, {
    x: cellX,
    y: cellY,
  });
  return { x: onPage.x - layer.x, y: onPage.y - layer.y };
}

/**
 * A point of the page on the sample room's first table, on the open ground east of the pieces: far
 * enough from every piece that pieces brought here meet, move and ride with none of the others in
 * reach, and with room on every side for a move of a few cells.
 */
export async function openGroundAt(page: Page): Promise<{ x: number; y: number }> {
  await page.waitForFunction(() => !!window.__axeTable?.sceneBoard(), undefined, { timeout: APP_START_MS });
  return page.evaluate(() => window.__axeTable.project(25.5 * 50, 10 * 50, 0)!);
}

/**
 * Takes the first table's tutorial away, as the menu of its boards does, for a spec it would stand
 * in the way of: the boards standing over the table's north edge, the note, and the dice, coin,
 * crate and light. The sample pieces stay. Call once the page is open.
 */
export async function putAwayTutorial(page: Page): Promise<void> {
  await page.waitForFunction(() => !!window.__axeTable, undefined, { timeout: APP_START_MS });
  await expect(page.locator('game-character').first()).toBeAttached({ timeout: APP_START_MS });
  await page.evaluate(() => window.__axeTable.putAwayTutorial());
  await expect(page.locator('[data-object-id^="tutorial"], white-board [data-surface^="tutorial"]')).toHaveCount(0, {
    timeout: 10000,
  });
}

/**
 * Sets the size of the table in view, in cells, from its settings: for a spec that builds on a white
 * board, which is made as wide and deep as the table, and is written for a board of the size given.
 * Puts the camera near the board over its middle again, as the page first stood it, and leaves the
 * settings open.
 */
export async function sizeTable(page: Page, width: number, height: number): Promise<void> {
  await openPanel(page, 'テーブル設定');
  const panel = page.locator('game-table-setting');
  await expect(panel).toBeVisible({ timeout: 10000 });
  for (const [name, value] of [
    ['table-width', width],
    ['table-height-num', height],
  ] as const) {
    const field = panel.locator(`input[name="${name}"]`);
    await field.fill(String(value));
    await field.press('Enter');
    await field.blur();
    await expect(field).toHaveValue(String(value));
  }
  await page.waitForFunction(
    ({ width, height }) => {
      const board = window.__axeTable.sceneBoard();
      return board !== null && board.widthPx === width * 50 && board.depthPx === height * 50;
    },
    { width, height },
    { timeout: 10000 }
  );
  await lookFromNear(page);
}

/**
 * Right-clicks the table to bring up context-menu. The pointer is taken off the table first (see
 * `pointerOff`), as the detail of a piece it was left resting on may stand over the point pressed.
 *
 * At start-up PeerMenu and ChatWindow open on their own over the left of the screen, and a click
 * there is taken by a ui-panel; the default, {@link tableMenuSpot}, is a point of the bare board clear
 * of them. PointerDeviceService raises its flag allowing contextmenu only on a click that goes
 * through mousedown, so a real `.click()` is used rather than dispatchEvent.
 */
export async function openTableContextMenu(page: Page, position?: { x: number; y: number }) {
  await pointerOff(page);
  const table = page.locator('#app-table-layer');
  await table.click({ button: 'right', position: position ?? (await tableMenuSpot(page)) });
  // context-menu is made with createComponent by ContextMenuService.open() and destroyed by
  // close(). While the element is in the DOM its items are always rendered, so waiting for an <li>
  // inside to appear tells for sure that the menu has been drawn.
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 7000 });
  return menu;
}

/** Makes a new character on the table. */
export async function createCharacter(page: Page) {
  const before = await page.locator('game-character').count();
  const menu = await openTableContextMenu(page);
  await menu.getByText('キャラクターを作成').click();
  await expect(page.locator('game-character')).toHaveCount(before + 1, { timeout: 10000 });
}

/** Makes a new dice symbol (D6) on the table, and gives back that die, the dice already there aside. */
export async function createDiceSymbol(page: Page): Promise<Locator> {
  const dice = page.locator('dice-symbol');
  const before = new Set(await dice.evaluateAll((all) => all.map((die) => die.getAttribute('data-object-id'))));
  const menu = await openTableContextMenu(page);
  await (await revealMenuEntry(page, menu, 'ダイスを作成')).hover();
  await expect(menu.getByText('D6')).toBeVisible({ timeout: 5000 });
  await menu.getByText('D6').click();
  let made = '';
  await expect
    .poll(
      async () => {
        const ids = await dice.evaluateAll((all) => all.map((die) => die.getAttribute('data-object-id') ?? ''));
        made = ids.find((id) => id !== '' && !before.has(id)) ?? '';
        return made;
      },
      { timeout: 10000 }
    )
    .not.toBe('');
  return page.locator(`dice-symbol[data-object-id="${made}"]`);
}

/** Makes a coin from the table's menu. */
export async function createCoin(page: Page): Promise<void> {
  const menu = await openTableContextMenu(page);
  await (await revealMenuEntry(page, menu, 'コインを作成')).click();
  await expect(page.locator('coin').first()).toBeAttached({ timeout: 10000 });
}

/** Makes a deck of playing cards from the table's menu. */
export async function createCardStack(page: Page): Promise<void> {
  const menu = await openTableContextMenu(page);
  await (await revealMenuEntry(page, menu, 'トランプの山札を作成')).click();
  await expect(page.locator('card-stack').first()).toBeAttached({ timeout: 10000 });
}

/**
 * Chooses the speaking character of novel mode. ng-select puts its panel of choices in a CDK
 * overlay right under body, which a locator scoped to visual-novel-overlay cannot reach.
 */
async function openVnSpeakerList(page: Page): Promise<Locator> {
  await page.locator('visual-novel-overlay [data-testid="vn-speaker"]').click();
  const panel = page.locator('.ng-dropdown-panel');
  await expect(panel).toBeVisible({ timeout: 5000 });
  return panel;
}

export async function selectVnSpeaker(page: Page, name: string) {
  const panel = await openVnSpeakerList(page);
  await page.locator('visual-novel-overlay [data-testid="vn-speaker"] input').fill(name);
  await panel.getByRole('option', { name, exact: true }).click();
  await expect(panel).toBeHidden({ timeout: 5000 });
}

/** The line input of novel mode. ng-select has an input too, so it is picked up by its data-testid. */
export function vnMessageInput(page: Page): Locator {
  return page.locator('visual-novel-overlay [data-testid="vn-message"]');
}

/**
 * The group of a context menu each entry kept out of the menu's first level is gathered in, by the
 * entry's name: the table's create menu, and a character's.
 */
export const MENU_GROUP_OF: Readonly<Record<string, string>> = {
  バフ編集: 'バフ・演出',
  バフの表示: 'バフ・演出',
  画像効果: 'バフ・演出',
  登録済み射程を出す: 'バフ・演出',
  演出を発動: 'バフ・演出',
  モデルの動き: 'バフ・演出',
  戦闘カットイン: 'バフ・演出',
  ダイスを展開する: 'バフ・演出',
  バフをすべて外す: 'バフ・演出',
  バフだけ外す: 'バフ・演出',
  デバフだけ外す: 'バフ・演出',
  値を既定値に戻す: 'バフ・演出',
  すべてリセット: 'バフ・演出',
  '視界・光源設定…': '視界と視点',
  視界範囲を表示: '視界と視点',
  ここから測る: '視界と視点',
  このコマの視点で見る: '視界と視点',
  全員をこのコマの視点にする: '視界と視点',
  全員の共有視点を解除する: '視界と視点',
  全員の画面をこのコマへ移す: '視界と視点',
  このコマを後ろから追う: '視界と視点',
  後ろから追うのをやめる: '視界と視点',
  名前を隠す: '表示と扱い',
  バフを隠す: '表示と扱い',
  'NPC にする': '表示と扱い',
  インベントリ非表示: '表示と扱い',
  手番をもたない: '表示と扱い',
  発言しない: '表示と扱い',
  手札を持たせる: '表示と扱い',
  高度設定: '表示と扱い',
  リソースのスライダー: '表示と扱い',
  公開範囲: '公開とオーナー',
  オーナー: '公開とオーナー',
  共有イベントリに移動: 'しまう',
  個人イベントリに移動: 'しまう',
  墓場に移動: 'しまう',
  姿が見えない: 'コマの状態',
  倒れている: 'コマの状態',
  転んでいる: 'コマの状態',
  その場から動けない: 'コマの状態',
  'ステルス（GMと持ち主・仲間にだけ見える）': 'コマの状態',
  乗り物にする: '乗り物',
  同乗できる: '乗り物',
  積める数: '乗り物',
  技能がなくても乗れる: '乗り物',
  乗る高さ: '乗り物',
  '卓のコマを全部、まとまりごとに並べる': 'コマを並べる',
  重なっているコマをほどく: 'コマを並べる',
};

/**
 * An entry of an open context menu, brought into view: where it stands on the menu's first level,
 * or in the group it is gathered in, which is opened on the way.
 */
export async function revealMenuEntry(page: Page, menu: Locator, name: string, exact = false): Promise<Locator> {
  const entry = menu.getByText(name, { exact }).first();
  if (await entry.isVisible()) return entry;
  const group = Object.entries(MENU_GROUP_OF).find(([key]) => key === name || (!exact && key.includes(name)))?.[1];
  if (group) await menu.getByText(group, { exact: true }).first().hover();
  await expect(entry).toBeVisible({ timeout: 5000 });
  return entry;
}

/** Turns a piece by dragging the handle given round its middle, as far as the drag takes it. */
export async function turnByHandle(page: Page, handle: Locator) {
  await handle.hover({ force: true });
  const box = (await handle.boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 70, { steps: 8 });
  await page.mouse.move(from.x + 90, from.y + 110, { steps: 8 });
  await page.mouse.up();
}

/** Says a line in the chat window as the piece named, chosen as the speaker by typing its name. */
export async function speakAs(page: Page, name: string, line: string): Promise<void> {
  const from = page.locator('chat-window .chat-select--from');
  const chosen = from.locator('.ng-value-label');
  if ((await chosen.textContent())?.trim() !== name) {
    // Typed rather than clicked: a settings panel may lie over the chat window.
    const search = from.locator('input[role="combobox"]');
    await search.fill(name);
    await expect(page.locator('.ng-dropdown-panel').getByRole('option', { name, exact: true })).toBeVisible();
    await search.press('Enter');
    await expect(chosen).toHaveText(name);
  }
  const input = chatInput(page).first();
  await input.fill(line);
  await input.press('Enter');
  await expectChatText(input, '');
}

/** Marks a piece of the starting table as a target, from its menu. */
export async function markTarget(page: Page, identifier: string): Promise<void> {
  // Some of the pieces marked stand under the chat window the room opens with, where no click reaches them.
  await sendMenuEvent(page.locator(`game-character[data-object-id="${identifier}"]`).first());
  const menu = page.locator('context-menu');
  await expect(menu.locator('li').first()).toBeVisible({ timeout: 7000 });
  await (await revealMenuEntry(page, menu, 'ターゲット', true)).click();
}

/**
 * Finds a point of a minigame's scene by the words the pointer shows over it, passing the mouse over a
 * grid of the part of the canvas given, as a share of its width and height, and gives where it is. The
 * point is a whole pixel of the page: a right click tells the page where it is in whole pixels, so a
 * point between two would be found on one thing and right clicked on the next where they meet.
 */
export async function pointOnScene(
  page: Page,
  canvas: Locator,
  title: string,
  within: { readonly x: readonly [number, number]; readonly y: readonly [number, number] }
): Promise<{ x: number; y: number }> {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('the scene is not on the screen');
  const steps = 12;
  for (let row = 0; row <= steps; row++) {
    for (let column = 0; column <= steps; column++) {
      const x = Math.round(box.x + box.width * (within.x[0] + ((within.x[1] - within.x[0]) * column) / steps));
      const y = Math.round(box.y + box.height * (within.y[0] + ((within.y[1] - within.y[0]) * row) / steps));
      await page.mouse.move(x, y);
      const shown = await page.evaluate(
        () =>
          new Promise<string | null>((resolve) =>
            requestAnimationFrame(() =>
              resolve(document.querySelector('[data-testid="minigame-scene-tip"] b')?.textContent?.trim() ?? null)
            )
          )
      );
      if (shown === title) return { x, y };
    }
  }
  throw new Error(`no point of the scene shows ${title}`);
}
