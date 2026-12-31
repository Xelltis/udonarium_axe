import { TableToolPress, type TableToolPressHost } from '@axe/features/tabletop/game-table/table-tool-press';
import { ADOPT_TOUCH_EVENT, type AdoptedTouch } from '@axe/features/tabletop/game-table/table-touch-gesture';

describe('TableToolPress', () => {
  let page: HTMLElement;
  let host: { [Deed in keyof TableToolPressHost]: ReturnType<typeof vi.fn<TableToolPressHost[Deed]>> };
  let presses: TableToolPress;
  let stop: () => void;
  const heardByTable = vi.fn();

  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML =
      '<div id="app-table-layer"><i data-board></i><p data-table-tool-band><b></b></p></div><section></section>';
    document.body.append(page);
    heardByTable.mockReset();
    page.addEventListener('pointerdown', heardByTable);
    host = { begin: vi.fn(() => true), goOn: vi.fn(), end: vi.fn(), cancel: vi.fn() };
    presses = new TableToolPress(host);
    stop = presses.listen();
  });

  afterEach(() => {
    stop();
    page.remove();
  });

  function send(type: string, on: string, init: PointerEventInit = {}, at = { x: 0, y: 0 }): void {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, ...init });
    for (const [key, value] of Object.entries({ clientX: at.x, clientY: at.y })) {
      Object.defineProperty(event, key, { value });
    }
    page.querySelector(on)!.dispatchEvent(event);
  }

  it('takes a press on the table for the tool, from its coming down to its letting go wherever that is', () => {
    send('pointerdown', '[data-board]');
    expect(presses.isDown).toBe(true);
    send('pointermove', 'section');
    send('pointermove', 'section', { pointerId: 9 });
    send('pointerup', 'section');

    expect(host.goOn).toHaveBeenCalledOnce();
    expect(host.end).toHaveBeenCalledOnce();
    expect(presses.isDown).toBe(false);
    expect(heardByTable).not.toHaveBeenCalled();
  });

  it('leaves the table a press beside it, on a tool standing over it, with another button, and one the tool refuses', () => {
    send('pointerdown', 'section');
    send('pointerdown', '[data-table-tool-band] b');
    send('pointerdown', '[data-board]', { button: 2 });
    expect(host.begin).not.toHaveBeenCalled();
    host.begin.mockReturnValue(false);
    send('pointerdown', '[data-board]');

    expect(presses.isDown).toBe(false);
    expect(heardByTable).toHaveBeenCalledTimes(4);
  });

  it('takes the next press after it was put away with a finger still down, and taken up again', () => {
    const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' });
    send('pointerdown', '[data-board]', finger(1));
    stop();
    send('pointerup', '[data-board]', finger(1));
    stop = presses.listen();
    send('pointerdown', '[data-board]', finger(2));

    expect(host.begin).toHaveBeenCalledTimes(2);
    expect(host.cancel).not.toHaveBeenCalled();
  });

  it('hands both fingers to the view when a second comes down, and takes no press until all of them are lifted', () => {
    const adopted = vi.fn<(touch: AdoptedTouch) => void>();
    page.addEventListener(ADOPT_TOUCH_EVENT, (event) => adopted((event as CustomEvent<AdoptedTouch>).detail));
    const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' });
    send('pointerdown', '[data-board]', finger(1), { x: 5, y: 6 });
    send('pointermove', '[data-board]', finger(1), { x: 15, y: 16 });
    send('pointerdown', '[data-board]', finger(2));

    expect(host.cancel).toHaveBeenCalledOnce();
    expect(adopted).toHaveBeenCalledWith({ pointerId: 1, clientX: 15, clientY: 16 });
    expect(heardByTable).toHaveBeenCalledOnce();

    send('pointerup', '[data-board]', finger(1));
    send('pointerdown', '[data-board]', finger(3));
    send('pointerup', '[data-board]', finger(2));
    send('pointerup', '[data-board]', finger(3));
    expect(host.end).not.toHaveBeenCalled();
    expect(host.begin).toHaveBeenCalledOnce();

    send('pointerdown', '[data-board]', finger(4));
    expect(host.begin).toHaveBeenCalledTimes(2);
  });

  it('hears nothing more once it is told to stop', () => {
    stop();
    send('pointerdown', '[data-board]');
    expect(host.begin).not.toHaveBeenCalled();
    expect(heardByTable).toHaveBeenCalledOnce();
  });
});
