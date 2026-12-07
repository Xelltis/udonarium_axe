import { readFileSync } from 'node:fs';

import { NO_DOCK_COLUMNS, tableRangeOf } from '@axe/domain/ui/panel-dock';
import { roomClearOf, SCREEN_EDGE_ATTRIBUTE, ScreenBox, screenEdgeBoxes } from '@axe/ui/screen-edge';

const SCREEN = { width: 1280, height: 800 };
const WHOLE = tableRangeOf(SCREEN, NO_DOCK_COLUMNS);

function box(left: number, top: number, right: number, bottom: number): ScreenBox {
  return { left, top, right, bottom };
}

describe('roomClearOf()', () => {
  it('is the whole range, a gap in from its edges, with nothing standing at them', () => {
    expect(roomClearOf(WHOLE, [], 8)).toEqual(box(8, 8, 1272, 792));
  });

  it('starts past a column standing down the left side, as the menu does', () => {
    expect(roomClearOf(WHOLE, [box(12, 70, 68, 610)], 8)).toEqual(box(76, 8, 1272, 792));
  });

  it('ends short of a column standing down the right side', () => {
    expect(roomClearOf(WHOLE, [box(1212, 12, 1268, 600)], 8)).toEqual(box(8, 8, 1204, 792));
  });

  it('starts under a bar along the top, and ends over one along the foot', () => {
    expect(roomClearOf(WHOLE, [box(230, 8, 1050, 52), box(190, 705, 1088, 787)], 8)).toEqual(box(8, 60, 1272, 697));
  });

  it('takes a button in a corner off the top or the foot, leaving the width whole', () => {
    expect(roomClearOf(WHOLE, [box(1228, 16, 1264, 52)], 8)).toEqual(box(8, 60, 1272, 792));
    expect(roomClearOf(WHOLE, [box(12, 752, 48, 788)], 8)).toEqual(box(8, 8, 1272, 744));
  });

  it('keeps clear of the furthest in of several at one edge', () => {
    const room = roomClearOf(WHOLE, [box(830, 16, 1216, 52), box(945, 50, 1240, 125), box(80, 20, 160, 44)], 8);

    expect(room).toEqual(box(8, 133, 1272, 792));
  });

  it('keeps to the table between the panels docked at its sides, a box over one of them taking nothing', () => {
    const range = tableRangeOf(SCREEN, { left: 300, right: 320, top: 0, bottom: 0 });

    expect(roomClearOf(range, [box(12, 70, 68, 610)], 8)).toEqual(box(308, 8, 952, 792));
    expect(roomClearOf(range, [box(290, 70, 346, 610)], 8)).toEqual(box(354, 8, 952, 792));
  });
});

describe('screenEdgeBoxes()', () => {
  const added: HTMLElement[] = [];

  function element(rect: DOMRect, marked = true): HTMLElement {
    const made = document.createElement('div');
    if (marked) made.setAttribute(SCREEN_EDGE_ATTRIBUTE, '');
    vi.spyOn(made, 'getBoundingClientRect').mockReturnValue(rect);
    document.body.appendChild(made);
    added.push(made);
    return made;
  }

  afterEach(() => {
    for (const made of added.splice(0)) made.remove();
    vi.restoreAllMocks();
  });

  it('reads the boxes of what is marked, leaving out what is drawn at no size', () => {
    element(new DOMRect(12, 70, 56, 540));
    element(new DOMRect(200, 8, 800, 44), false);
    element(new DOMRect(0, 0, 0, 0));

    expect(screenEdgeBoxes(document)).toEqual([box(12, 70, 68, 610)]);
  });
});

describe('what stands over the table at the edges of the screen', () => {
  /** Each part that stands there, by the file that marks it. */
  const MARKED: readonly string[] = [
    'ui/directives/widget-place.directive.ts',
    'features/menu/fab-drawer/fab-drawer.component.html',
    'features/pl-tools/pl-toolbar/pl-toolbar.component.html',
    'features/gm-tools/gm-toolbar/gm-toolbar.component.html',
    'features/media/mini-jukebox/mini-jukebox.component.html',
    'features/visual-novel/visual-novel-overlay/visual-novel-overlay.component.html',
  ];

  it('is marked by each part that stands there: the widgets, the menu, the toolbars, the music player and novel mode', () => {
    const unmarked = MARKED.filter((path) => !readFileSync(`src/app/${path}`, 'utf8').includes(SCREEN_EDGE_ATTRIBUTE));

    expect(unmarked).toEqual([]);
  });
});
