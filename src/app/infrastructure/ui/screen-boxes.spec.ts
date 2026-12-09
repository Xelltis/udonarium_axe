import { readFileSync } from 'node:fs';

import { ScreenBox } from '@axe/domain/ui/screen-box';
import {
  PANEL_FRAME_ATTRIBUTE,
  panelFrameBoxes,
  SCREEN_EDGE_ATTRIBUTE,
  screenEdgeBoxes,
} from '@axe/infrastructure/ui/screen-boxes';

function box(left: number, top: number, right: number, bottom: number): ScreenBox {
  return { left, top, right, bottom };
}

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

describe('panelFrameBoxes()', () => {
  const added: HTMLElement[] = [];

  afterEach(() => {
    for (const made of added.splice(0)) made.remove();
    vi.restoreAllMocks();
  });

  it('reads the boxes of the frames marked as taking room, and of nothing else', () => {
    for (const [rect, marked] of [
      [new DOMRect(100, 60, 400, 300), PANEL_FRAME_ATTRIBUTE],
      [new DOMRect(12, 70, 56, 540), SCREEN_EDGE_ATTRIBUTE],
    ] as const) {
      const made = document.createElement('div');
      made.setAttribute(marked, '');
      vi.spyOn(made, 'getBoundingClientRect').mockReturnValue(rect);
      document.body.appendChild(made);
      added.push(made);
    }

    expect(panelFrameBoxes(document)).toEqual([box(100, 60, 500, 360)]);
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
