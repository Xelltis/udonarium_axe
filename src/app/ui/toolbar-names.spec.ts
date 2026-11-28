import { BUTTON_NAME_MARK } from '@axe/ui/components/icon-button/icon-button.component';
import { fitToolbarNames, namesToHide, TOOLBAR_WIDEST_MARK } from '@axe/ui/toolbar-names';

describe('namesToHide', () => {
  it('hides none of the names of a row that is within its room', () => {
    expect(namesToHide([60, 80, 40], 0)).toBe(0);
    expect(namesToHide([60, 80, 40], -120)).toBe(0);
  });

  it('hides names from the end, stopping at the first that brings the row in', () => {
    expect(namesToHide([60, 80, 40], 0.4)).toBe(1);
    expect(namesToHide([60, 80, 40], 40)).toBe(1);
    expect(namesToHide([60, 80, 40], 40.5)).toBe(2);
    expect(namesToHide([60, 80, 40], 120)).toBe(2);
  });

  it('hides every name of a row too wide even without them, and no more than there are', () => {
    expect(namesToHide([60, 80, 40], 181)).toBe(3);
    expect(namesToHide([], 500)).toBe(0);
  });
});

describe('fitToolbarNames', () => {
  const ONE_ROW = 46;
  const WINDOW = 1440;
  const GAP = 4;
  const made: HTMLElement[] = [];

  interface Drawn {
    /** Width the bar as drawn has beyond what its parts add up to when measured. */
    readonly unmeasured?: number;
    /** A part whose width changes with what it says: how wide it is now, and the widest it may be. */
    readonly changing?: { now: number; most: number };
  }

  /**
   * A bar `whole` px wide on one line with every name written, its names of the widths given, laid
   * out the way a page lays one out: it stands a second row tall when what it holds is wider than
   * the room it has, which is its own cap or what the window has left to the right of where it
   * stands, whichever is less.
   */
  function bar(nameWidths: number[], whole: number, drawn: Drawn = {}): { element: HTMLElement; names: HTMLElement[] } {
    const element = document.createElement('div');
    const names = nameWidths.map((width) => {
      const button = document.createElement('button');
      button.style.columnGap = `${GAP}px`;
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      name.getBoundingClientRect = () => ({ width }) as DOMRect;
      button.appendChild(name);
      element.appendChild(button);
      return name;
    });
    const part = document.createElement('span');
    if (drawn.changing) {
      part.setAttribute(TOOLBAR_WIDEST_MARK, '');
      part.style.maxWidth = `${drawn.changing.most}px`;
      element.appendChild(part);
    }
    const partWidth = () => Number.parseFloat(part.style.minWidth) || (drawn.changing?.now ?? 0);
    const held = () =>
      whole +
      partWidth() -
      (drawn.changing?.now ?? 0) -
      names.reduce((sum, name, at) => sum + (name.hidden ? nameWidths[at] + GAP : 0), 0);
    element.getBoundingClientRect = () => ({ width: held() }) as DOMRect;
    Object.defineProperty(element, 'offsetHeight', {
      configurable: true,
      get: () => {
        if (element.style.flexWrap === 'nowrap') return ONE_ROW;
        const cap = Number.parseFloat(element.style.maxWidth) || Infinity;
        const room = Math.min(cap, WINDOW - (Number.parseFloat(element.style.left) || 0));
        return held() + (drawn.unmeasured ?? 0) > room ? ONE_ROW * 2 - 10 : ONE_ROW;
      },
    });
    document.body.appendChild(element);
    made.push(element);
    return { element, names };
  }

  const written = (names: HTMLElement[]) => names.map((name) => !name.hidden);

  afterEach(() => {
    for (const element of made.splice(0)) element.remove();
  });

  it('writes every name of a bar that fits its room on one row', () => {
    const { element, names } = bar([60, 80, 40], 900);

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([true, true, true]);
  });

  it('writes the names at the front and leaves the ones past the room as their icon alone', () => {
    const { element, names } = bar([60, 80, 40, 70], 1200);

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([true, true, false, false]);
  });

  it('counts the gap a name stands off its icon by into what hiding it gives back', () => {
    const { element, names } = bar([60, 80, 40, 97], 1200);

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([true, true, true, false]);
  });

  it('hides a name for a row that runs a fraction of a pixel past its room', () => {
    const { element, names } = bar([60, 80, 40], 1100.4);

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([true, true, false]);
  });

  it('gives up one more name for as long as the bar as drawn still stands taller than one row', () => {
    const { element, names } = bar([60, 80, 40, 70], 1150, { unmeasured: 60 });
    element.style.maxWidth = '1100px';

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([true, true, false, false]);
  });

  it('stops at no name left for a bar that is two rows tall without any', () => {
    const { element, names } = bar([60, 80], 1500);
    element.style.maxWidth = '1100px';

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([false, false]);
  });

  it('hides no more names for a bar that stands far in from the left edge, where the window leaves it less room', () => {
    const { element, names } = bar([60, 80, 40, 70], 1200);
    element.style.maxWidth = '1100px';
    element.style.left = '500px';

    fitToolbarNames(element, 1100);

    expect(written(names)).toEqual([true, true, false, false]);
    expect(element.style.left).toBe('500px');
  });

  it('counts a part whose width changes with what it says at its widest, whatever it says now', () => {
    const short = bar([60, 80, 40], 1000, { changing: { now: 90, most: 256 } });
    const long = bar([60, 80, 40], 1150, { changing: { now: 240, most: 256 } });

    fitToolbarNames(short.element, 1100);
    fitToolbarNames(long.element, 1100);

    expect(written(short.names)).toEqual([true, false, false]);
    expect(written(long.names)).toEqual(written(short.names));
    expect(short.element.querySelector<HTMLElement>(`[${TOOLBAR_WIDEST_MARK}]`)!.style.minWidth).toBe('');
  });

  it('starts from every name each time, so names hidden for a narrow room come back in a wide one', () => {
    const { element, names } = bar([60, 80, 40, 70], 1200);
    fitToolbarNames(element, 1000);
    expect(written(names)).toEqual([true, false, false, false]);

    fitToolbarNames(element, 1300);

    expect(written(names)).toEqual([true, true, true, true]);
  });

  it('leaves the bar laid out as it was once it has been measured', () => {
    const { element } = bar([60, 80], 1200);
    element.style.maxWidth = '1100px';

    fitToolbarNames(element, 1100);

    expect(element.style.maxWidth).toBe('1100px');
    expect(element.style.flexWrap).toBe('');
    expect(element.style.width).toBe('');
    expect(element.style.left).toBe('');
  });

  it('has nothing to do for a bar that names none of its tools', () => {
    const { element } = bar([], 1400);

    expect(() => fitToolbarNames(element, 1100)).not.toThrow();
  });
});
