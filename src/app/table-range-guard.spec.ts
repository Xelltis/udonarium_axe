import { readdirSync, readFileSync } from 'node:fs';

/**
 * Where on the page the table is drawn is answered in one place: `PanelDockService.tableRange` for
 * script, and the `--axe-table-*` properties it writes for styles. What is drawn over the table or
 * kept to it reads its range there, so panels docked at the edges move it in from them. These
 * guard the ways back to reading the window instead, which would leave a new thing under the
 * docked panels.
 */

const ROOT = 'src/app/';

/** Every file under the app whose path the test keeps. */
function sources(keep: (path: string) => boolean): string[] {
  return (readdirSync(ROOT, { recursive: true }) as string[])
    .map((path) => path.replaceAll('\\', '/'))
    .filter(keep)
    .sort();
}

/** The files that may read the window's size, each for the whole window and why. */
const WINDOW_SIZE_READERS: Readonly<Record<string, string>> = {
  'app.component.ts': 'places the panels the room opens with, before any panel can be docked',
  'application/ui/keyboard-inset.service.ts': 'measures the keyboard on the screen against the window',
  'application/ui/panel-dock.service.ts': 'answers the range itself',
  'application/ui/panel.service.ts': 'keeps a floating panel on the screen, which it may cover whole',
  'core/transform/css-number.ts': 'reads lengths written in vw and vh',
  'core/util/dom-node.ts': 'reads the size of the window a node stands in, that of a panel taken out or this one',
  'features/alarm/alarm-event-handler.service.ts': 'opens the alarm panel somewhere on the screen',
  'features/battle-cut-in/battle-cut-in-overlay/battle-cut-in-overlay.component.ts':
    'covers the whole screen, docked panels included',
  'features/bug-report/bug-report-facts.service.ts': 'tells how large the window is in a report',
  'features/card/hand-rail/hand-rail.component.ts':
    'follows the window being resized; fits its fan to the range by the docked columns',
  'features/character/game-character-sheet/cut-in-portrait-fit-dialog.component.ts': 'sizes a dialog to the screen',
  'features/chat/chat-input/chat-input.component.ts': 'finds room for a pop-up below the input',
  'features/chat/chat-stream/chat-stream-panel.service.ts': 'opens a floating panel at the edge of the screen',
  'features/chat/chat-ticker/chat-ticker.component.ts': 'runs round the whole screen, as it does beside docked panels',
  'features/chat/stamp/stamp-picker.service.ts': 'opens a floating panel in the middle of the screen',
  'features/dungeon-run/standing-marks/standing-marks.component.ts':
    'stands a tip over the pointer up from the foot of the window it is fixed to, kept within the range',
  'features/dungeon-run/way-tip/way-tip.component.ts':
    'stands a tip left of or over the pointer by the edge of the window it is fixed to, kept within the range',
  'features/extensions/extensions-panel/extensions-panel.component.ts':
    'opens an extension beside the panel, which may stand anywhere in the window',
  'features/first-person/first-person-view/first-person-view.component.ts':
    'stands in for its own box before that is measured',
  'features/hotbar/hotbar-bar/hotbar-bar.component.ts':
    'stands at the foot of the table on a phone, and opens its editor beside a slot',
  'features/inventory/inventory-round-view/inventory-round-view.component.ts':
    'fits what a panel shows and its pop-ups to the screen',
  'features/inventory/overview-panel/overview-panel.component.ts':
    'keeps a detail opened beside the pointer on the screen; stands those at the edges by the range',
  'features/map-editor/editor/texture-crop-dialog.component.ts': 'sizes a dialog to the screen',
  'features/media/cut-in-event-handler.service.ts': 'places cut-ins, which are laid over the whole screen',
  'features/media/cut-in-window/cut-in-window.component.ts': 'places cut-ins, which are laid over the whole screen',
  'features/menu/fab-drawer/fab-drawer.component.ts':
    'opens the drawer on whichever side of the menu button the screen has room',
  'features/mobile/mobile-shell/mobile-shell.component.ts': 'lays out a phone, where nothing is docked',
  'features/panels/panel-layout.service.ts': 'fits the saved window layouts to the screen',
  'features/panels/room-panel.service.ts':
    'places the panels that follow the welcome of a browser new to the app where the room opens with them',
  'features/tabletop/game-table/table-mouse-gesture.ts':
    'scrolls a page of the wheel by the height of the window, as the browser counts a page',
  'features/visual-novel/visual-novel-overlay/visual-novel-overlay.component.ts': 'covers the whole screen',
  'features/watch/watch-page/watch-page.component.ts': 'is a page of its own, with no table and no docks',
  'ui/anchored-popover.ts': 'keeps a pop-up on the screen',
  'ui/components/button-guide/button-guide.component.ts':
    'writes the names beside the menu button where the screen has room',
  'ui/components/context-menu/context-menu.component.ts': 'keeps a menu on the screen, over docked panels too',
  'ui/components/four-way-radial-menu/four-way-radial-menu.component.ts': 'keeps a menu on the screen',
  'ui/components/image-editor/image-edit-queue.service.ts': 'opens the editor in the middle of the screen',
  'ui/components/place-spotlight/place-spotlight.component.ts': 'lights a thing anywhere on the screen',
  'ui/components/portrait-list/portrait-list.component.ts':
    'draws the pop-up of portraits out to the edge of the screen',
  'ui/components/shortcut-sheet/shortcut-sheet.component.ts': 'opens a sheet over the screen',
  'ui/components/ui-panel/panel-content-fit.ts': 'widens the window of its own a panel was taken out into',
  'ui/directives/text-tooltip.directive.ts': 'keeps a tooltip on the screen',
  'ui/near-rows/near-rows.ts': 'draws first the rows of a long list the window leaves in sight',
};

/** The templates that may stand a fixed box by the window, each for the whole window and why. */
const WINDOW_BOX_TEMPLATES: Readonly<Record<string, string>> = {
  'features/mobile/mobile-shell/mobile-shell.component.html': 'lays out a phone, where nothing is docked',
  'features/replay/replay-board-banner/replay-board-banner.component.html':
    'says the whole screen is a replay, inside a frame round the whole of it',
  'features/replay/replay-staging-banner/replay-staging-banner.component.html':
    'stands with the banner of a replay played on the board',
  'features/yoki/yoki-door/yoki-door.component.html': 'asks over the whole window, docks and all',
  'features/scenario-share/scenario-door/scenario-door.component.html':
    'asks about the scenario the page was opened for, in the middle of the screen before there is a room to look at',
  'ui/components/shortcut-sheet/shortcut-sheet.component.html': 'lays the sheet of keys over the whole screen',
  'ui/components/snackbar/snackbar.component.html':
    'speaks across the whole screen, over the band docked at the foot of it where there is one',
};

/**
 * Whether a fixed box's classes stand it or size it by the window rather than by the table's range:
 * across, in the middle of the window or its whole width, and down, in its middle or up from its foot,
 * which leaves the box under a band docked there.
 */
function standsByWindow(classes: readonly string[]): boolean {
  if (!classes.includes('fixed')) return false;
  if (classes.includes('left-1/2') || classes.includes('inset-x-0')) return true;
  if (classes.includes('top-1/2') || classes.some((name) => /^bottom-/.test(name))) return true;
  return classes.some((name) => /\d+vw/.test(name) && !name.includes('--axe-table-width'));
}

describe('the range of the table across the page', () => {
  it('is read from the window only where the whole window is meant', () => {
    const readers = sources((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts')).filter((path) =>
      /\binner(?:Width|Height)\b/.test(readFileSync(ROOT + path, 'utf8'))
    );

    expect(readers).toEqual(Object.keys(WINDOW_SIZE_READERS).sort());
  });

  it('stands fixed boxes by the window only where the whole window is meant', () => {
    const byWindow = sources((path) => path.endsWith('.html')).filter((path) =>
      [...readFileSync(ROOT + path, 'utf8').matchAll(/\bclass="([^"]*)"/g)].some((match) =>
        standsByWindow(match[1].split(/\s+/))
      )
    );

    expect(byWindow).toEqual(Object.keys(WINDOW_BOX_TEMPLATES).sort());
  });

  it('tells a box stood by the window from one stood by the table', () => {
    expect(standsByWindow(['fixed', 'left-1/2', '-translate-x-1/2'])).toBe(true);
    expect(standsByWindow(['fixed', 'inset-x-0', 'mx-auto'])).toBe(true);
    expect(standsByWindow(['fixed', 'table-centre-x', 'max-w-[92vw]'])).toBe(true);
    expect(standsByWindow(['fixed', 'table-centre-x', 'max-w-[min(92vw,var(--axe-table-width))]'])).toBe(false);
    expect(standsByWindow(['fixed', 'table-inset-x', 'mx-auto'])).toBe(false);
    expect(standsByWindow(['absolute', 'left-1/2'])).toBe(false);
    expect(standsByWindow(['fixed', 'table-centre-x', 'bottom-28'])).toBe(true);
    expect(standsByWindow(['fixed', 'table-centre-x', 'table-bottom-28'])).toBe(false);
    expect(standsByWindow(['fixed', 'table-centre-x', 'table-over-band-28'])).toBe(false);
    expect(standsByWindow(['fixed', 'table-centre-x', 'top-1/2'])).toBe(true);
    expect(standsByWindow(['fixed', 'table-centre-x', 'table-centre-y'])).toBe(false);
  });
});
