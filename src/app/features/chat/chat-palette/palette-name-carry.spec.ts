import type { PaletteDesk, PaletteOut } from '@axe/features/chat/chat-palette/palette-desk';
import { PaletteNameCarry } from '@axe/features/chat/chat-palette/palette-name-carry';
import { type PaletteNameRow, PaletteNameRowsService } from '@axe/features/chat/chat-palette/palette-name-rows.service';

/** Three names of 80px in a row, over a window 260px wide and 200px high. */
function windowAt(left: number, names = 3): { pane: HTMLElement; row: PaletteNameRow; marks: (number | null)[] } {
  const box = (x: number, y: number, width: number, height: number) => () => new DOMRect(x, y, width, height);
  const pane = document.createElement('div');
  pane.getBoundingClientRect = box(left, 0, 260, 200);
  const drawn = Array.from({ length: names }, (_, at) => {
    const name = document.createElement('span');
    name.getBoundingClientRect = box(left + 5 + at * 85, 5, 80, 26);
    pane.append(name);
    return name;
  });
  document.body.append(pane);
  const marks: (number | null)[] = [];
  return {
    pane,
    marks,
    row: {
      pane,
      desk: () => ({ out: () => drawn }) as unknown as PaletteDesk,
      names: () => drawn,
      mark: (at) => marks.push(at),
    },
  };
}

describe('PaletteNameCarry', () => {
  const out = { piece: {}, crowd: null } as PaletteOut;
  let rows: PaletteNameRowsService;
  let own: ReturnType<typeof windowAt>;
  let other: ReturnType<typeof windowAt>;
  let carry: PaletteNameCarry;
  let mayPart: boolean;
  let told: unknown[];

  beforeEach(() => {
    vi.useFakeTimers();
    rows = new PaletteNameRowsService();
    [own, other] = [windowAt(0), windowAt(400)];
    rows.add(own.row);
    rows.add(other.row);
    vi.spyOn(document, 'elementFromPoint').mockImplementation((x) =>
      x < 260 ? own.pane : x >= 400 && x < 660 ? other.pane : null
    );
    mayPart = true;
    told = [];
    carry = new PaletteNameCarry(rows, {
      row: () => own.row,
      scroller: () => own.pane,
      land: (_, { row, at }) => told.push([row === own.row ? 'own' : 'other', at]),
      mayPart: () => mayPart,
      part: (_, x, y) => told.push(['part', x, y]),
      menu: () => told.push('menu'),
    });
  });

  afterEach(() => {
    carry.giveUp();
    vi.useRealTimers();
    vi.restoreAllMocks();
    own.pane.remove();
    other.pane.remove();
  });

  const at = (x: number, y: number, pointerType = 'mouse') => ({ clientX: x, clientY: y, pointerId: 1, pointerType });
  const down = (x: number, y: number, type?: string) =>
    carry.press(new PointerEvent('pointerdown', at(x, y, type)), out);
  const send = (kind: string, x: number, y: number) => document.dispatchEvent(new PointerEvent(kind, at(x, y)));
  const clickIsSwallowed = () => {
    const click = new MouseEvent('click', { cancelable: true });
    carry.click(click);
    return click.defaultPrevented;
  };

  it('leaves a press that goes nowhere to be the click of the name', () => {
    down(20, 15);
    send('pointermove', 22, 16);
    send('pointerup', 22, 16);

    expect([told, carry.carried(), clickIsSwallowed()]).toEqual([[], null, false]);
  });

  it('takes a name up as a mouse pulls it, shows where it would stand, and puts it there', () => {
    down(20, 15);
    send('pointermove', 60, 15);
    expect(carry.carried()).toMatchObject({ x: 60, parts: false });
    send('pointermove', 150, 15);
    expect(own.marks.at(-1)).toBe(2);

    send('pointerup', 150, 15);

    expect(told).toEqual([['own', 2]]);
    expect([own.marks.at(-1), carry.carried(), clickIsSwallowed(), clickIsSwallowed()]).toEqual([
      null,
      null,
      true,
      false,
    ]);
  });

  it('puts a name nowhere let go of away from the names of the windows', () => {
    down(20, 15);
    send('pointermove', 100, 120);
    send('pointerup', 100, 120);

    expect(told).toEqual([['own', null]]);
  });

  it('goes over to another window, and has one of its own over none where it may', () => {
    down(20, 15);
    send('pointermove', 500, 15);
    expect(other.marks.at(-1)).toBe(1);
    send('pointerup', 500, 15);

    down(20, 15);
    send('pointermove', 330, 50);
    expect(carry.carried()?.parts).toBe(true);
    send('pointerup', 330, 50);

    mayPart = false;
    down(20, 15);
    send('pointermove', 330, 50);
    expect(carry.carried()?.parts).toBe(false);
    send('pointerup', 330, 50);
    expect(told).toEqual([
      ['other', 1],
      ['part', 330, 50],
    ]);
  });

  it('goes over to another window let go of anywhere on it, last where that is away from its names', () => {
    down(20, 15);
    send('pointermove', 500, 150);
    expect([other.marks.at(-1), carry.carried()?.parts]).toEqual([3, false]);
    send('pointerup', 500, 150);

    expect(told).toEqual([['other', 3]]);
  });

  it('is given up by Escape', () => {
    down(20, 15);
    send('pointermove', 150, 15);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    send('pointerup', 150, 15);

    expect([told, carry.carried()]).toEqual([[], null]);
  });

  describe('under a finger', () => {
    it('scrolls the row until it is held on a name, which it then carries', () => {
      down(20, 15, 'touch');
      send('pointermove', 60, 15);
      vi.advanceTimersByTime(1000);
      expect(carry.carried()).toBeNull();
      send('pointerup', 60, 15);

      down(20, 15, 'touch');
      vi.advanceTimersByTime(400);
      expect(carry.carried()).not.toBeNull();
      const scroll = new Event('touchmove', { cancelable: true });
      carry.touchMove(scroll);
      expect(scroll.defaultPrevented).toBe(true);
      send('pointermove', 150, 15);
      send('pointerup', 150, 15);

      expect(told).toEqual([['own', 2]]);
    });

    it('opens the menu of the name let go of where it was taken up', () => {
      down(20, 15, 'touch');
      expect(carry.isUnderFinger).toBe(true);
      vi.advanceTimersByTime(400);
      send('pointerup', 21, 15);

      expect(told).toEqual(['menu']);
    });
  });
});
