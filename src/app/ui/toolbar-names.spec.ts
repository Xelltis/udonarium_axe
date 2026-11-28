import { BUTTON_NAME_MARK, fitToolbarNames, namesToHide } from '@axe/ui/toolbar-names';

describe('namesToHide', () => {
  it('hides none of the names of a row that is within its room', () => {
    expect(namesToHide([60, 80, 40], 0)).toBe(0);
    expect(namesToHide([60, 80, 40], -120)).toBe(0);
  });

  it('hides names from the end, stopping at the first that brings the row in', () => {
    expect(namesToHide([60, 80, 40], 1)).toBe(1);
    expect(namesToHide([60, 80, 40], 40)).toBe(1);
    expect(namesToHide([60, 80, 40], 41)).toBe(2);
    expect(namesToHide([60, 80, 40], 120)).toBe(2);
  });

  it('hides every name of a row too wide even without them, and no more than there are', () => {
    expect(namesToHide([60, 80, 40], 181)).toBe(3);
    expect(namesToHide([], 500)).toBe(0);
  });
});

describe('fitToolbarNames', () => {
  const made: HTMLElement[] = [];

  /** A bar of buttons each `icon` px wide with a name of the width given, drawn `whole` px wide on one row. */
  function bar(nameWidths: number[], whole: number): { element: HTMLElement; names: HTMLElement[] } {
    const element = document.createElement('div');
    const names = nameWidths.map((width) => {
      const button = document.createElement('button');
      button.style.columnGap = '4px';
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      Object.defineProperty(name, 'offsetWidth', { configurable: true, get: () => width });
      button.appendChild(name);
      element.appendChild(button);
      return name;
    });
    Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => whole });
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
  });

  it('has nothing to do for a bar that names none of its tools', () => {
    const { element } = bar([], 1400);

    expect(() => fitToolbarNames(element, 1100)).not.toThrow();
  });
});
