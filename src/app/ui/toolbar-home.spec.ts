import { ToolbarHome, toolbarLeft } from '@axe/ui/toolbar-home';

describe('toolbarLeft', () => {
  it('leaves a toolbar that fits where it was put', () => {
    expect(toolbarLeft(206, 1000, 1440)).toBe(206);
  });

  it('moves one too wide for where it was put in by as little as brings it into the window', () => {
    expect(toolbarLeft(206, 1300, 1440)).toBe(132);
  });

  it('keeps a gap from the left edge for one as wide as the window allows, or put off the left', () => {
    expect(toolbarLeft(206, 1424, 1440)).toBe(8);
    expect(toolbarLeft(-40, 300, 1440)).toBe(8);
  });
});

describe('ToolbarHome', () => {
  function bar(left: number, width: number): HTMLElement {
    const element = document.createElement('div');
    element.style.left = `${left}px`;
    Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => width });
    return element;
  }

  function widen(element: HTMLElement, width: number): void {
    Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => width });
  }

  beforeEach(() => vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440));
  afterEach(() => vi.restoreAllMocks());

  it('moves a toolbar in while it is too wide for where it was put, and back once it fits there again', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.note(element);

    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('132px');

    widen(element, 1000);
    home.settle(element);
    expect(element.style.left).toBe('206px');
  });

  it('takes where a toolbar is dragged to as where it was put from then on', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.note(element);

    element.style.left = '40px';
    home.note(element);
    widen(element, 1300);
    home.settle(element);
    widen(element, 1000);
    home.settle(element);

    expect(element.style.left).toBe('40px');
  });

  it('takes where a toolbar stands as its home the first time it is settled, where nobody said', () => {
    const home = new ToolbarHome();
    const element = bar(300, 1300);

    home.settle(element);

    expect(element.style.left).toBe('132px');
  });
});
