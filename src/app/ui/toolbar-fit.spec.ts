import { BUTTON_NAME_MARK } from '@axe/ui/components/icon-button/icon-button.component';
import {
  BAR_CELL_MARK,
  BAR_MORE_MARK,
  cellsPutAway,
  fitToolbarRow,
  NAME_LEFT_OUT,
  showWholeToolbar,
  wantsMoreRoom,
} from '@axe/ui/toolbar-fit';

describe('fitting a toolbar to its room', () => {
  /** How wide a mark is with nothing written under it, the button that opens what is put away, and what always stands. */
  const MARK = 36;
  const MORE = 40;
  const ALWAYS = 100;
  const made: HTMLElement[] = [];

  /**
   * A bar of cells named `a`, `b` and on, each as wide as its name while the name is written, and one
   * after them that is never put away.
   */
  function bar(nameWidths: number[]): HTMLElement {
    const element = document.createElement('div');
    const cells = nameWidths.map((width, at) => {
      const cell = document.createElement('span');
      cell.setAttribute(BAR_CELL_MARK, String.fromCharCode(97 + at));
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      cell.appendChild(name);
      element.appendChild(cell);
      return { cell, name, width };
    });
    const more = document.createElement('button');
    more.setAttribute(BAR_MORE_MARK, '');
    element.appendChild(more);
    const width = () =>
      cells.reduce((sum, { cell, name, width }) => {
        if (cell.style.display === 'none') return sum;
        return sum + (name.hasAttribute(NAME_LEFT_OUT) ? MARK : Math.max(MARK, width));
      }, ALWAYS) + (more.style.display === 'none' ? 0 : MORE);
    element.getBoundingClientRect = () => ({ width: width() }) as DOMRect;
    document.body.appendChild(element);
    made.push(element);
    return element;
  }

  const written = (element: HTMLElement) =>
    [...element.querySelectorAll(`[${BUTTON_NAME_MARK}]`)].map((name) => !name.hasAttribute(NAME_LEFT_OUT));
  const offersMore = (element: HTMLElement) =>
    element.querySelector<HTMLElement>(`[${BAR_MORE_MARK}]`)!.style.display !== 'none';

  afterEach(() => {
    for (const element of made.splice(0)) element.remove();
  });

  it('draws everything where it fits, with nothing to open', () => {
    const element = bar([60, 80, 40]);

    fitToolbarRow(element, ALWAYS + 180);

    expect(written(element)).toEqual([true, true, true]);
    expect([cellsPutAway(element), offersMore(element), wantsMoreRoom(element)]).toEqual([[], false, false]);
  });

  it('leaves names out from the end, as few as bring the row in, before it puts any tool away', () => {
    const element = bar([60, 80, 40, 70]);

    fitToolbarRow(element, ALWAYS + 215);

    expect(written(element)).toEqual([true, true, false, false]);
    expect([cellsPutAway(element), offersMore(element), wantsMoreRoom(element)]).toEqual([[], false, true]);
  });

  it('puts tools away from the end behind the button that opens them, whose own room it counts', () => {
    const element = bar([60, 80, 40, 70]);

    fitToolbarRow(element, ALWAYS + 4 * MARK - 1);

    expect(written(element)).toEqual([false, false, false, false]);
    expect(cellsPutAway(element)).toEqual(['c', 'd']);
    expect([offersMore(element), wantsMoreRoom(element)]).toEqual([true, true]);
  });

  it('puts away every tool that may be where even that is not enough, and nothing else', () => {
    const element = bar([60, 80]);

    fitToolbarRow(element, 20);

    expect(cellsPutAway(element)).toEqual(['a', 'b']);
    expect(offersMore(element)).toBe(true);
  });

  it('starts from everything each time, so what a narrow room left out comes back in a wide one', () => {
    const element = bar([60, 80, 40]);
    fitToolbarRow(element, ALWAYS + 2 * MARK);
    expect(cellsPutAway(element)).not.toEqual([]);

    fitToolbarRow(element, 1000);

    expect(written(element)).toEqual([true, true, true]);
    expect([cellsPutAway(element), offersMore(element)]).toEqual([[], false]);
  });

  it('draws a bar whole where it is not a row, whatever a row left out of it', () => {
    const element = bar([60, 80, 40]);
    fitToolbarRow(element, 20);

    showWholeToolbar(element);

    expect(written(element)).toEqual([true, true, true]);
    expect([cellsPutAway(element), offersMore(element)]).toEqual([[], false]);
  });

  it('leaves the bar laid out as it was once it has been measured', () => {
    const element = bar([60, 80]);
    Object.assign(element.style, { left: '500px', width: '700px', maxWidth: '100vw' });

    fitToolbarRow(element, 150);

    expect([element.style.left, element.style.width, element.style.maxWidth, element.style.flexWrap]).toEqual([
      '500px',
      '700px',
      '100vw',
      '',
    ]);
  });
});
