import { BUTTON_NAME_MARK } from '@axe/ui/components/icon-button/icon-button.component';
import { ToolbarHome, toolbarLeft, toolbarRoom } from '@axe/ui/toolbar-home';

describe('toolbarLeft', () => {
  it('leaves a toolbar that fits where it was put', () => {
    expect(toolbarLeft(206, 1000, 1440)).toBe(206);
  });

  it('moves one too wide for where it was put in by as little as leaves a gap at the side', () => {
    expect(toolbarLeft(206, 1300, 1440)).toBe(132);
    expect(toolbarLeft(1141, 300, 1440)).toBe(1132);
  });

  it('draws one let go against the very edge in from it by the same gap', () => {
    expect(toolbarLeft(0, 300, 1440)).toBe(8);
    expect(toolbarLeft(1140, 300, 1440)).toBe(1132);
  });

  it('keeps a gap from the left edge for one as wide as the window allows, or put off the left', () => {
    expect(toolbarLeft(206, 1424, 1440)).toBe(8);
    expect(toolbarLeft(-40, 300, 1440)).toBe(8);
  });
});

describe('toolbarRoom', () => {
  it('is the window less a gap at each side, and no more than a bar may be on a wide one', () => {
    expect(toolbarRoom(1000)).toBe(984);
    expect(toolbarRoom(1440)).toBe(1100);
  });
});

describe('ToolbarHome', () => {
  const made: HTMLElement[] = [];
  const stops: (() => void)[] = [];

  function bar(left: number | null, width: number): HTMLElement {
    const element = document.createElement('div');
    if (left !== null) element.style.left = `${left}px`;
    widen(element, width);
    document.body.appendChild(element);
    made.push(element);
    return element;
  }

  function widen(element: HTMLElement, width: number): void {
    Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => width });
  }

  /** Moves a bar the way a hand does: taken hold of, moved, and let go. */
  function drag(home: ToolbarHome, element: HTMLElement, left: number): void {
    home.hold(element);
    element.style.left = `${left}px`;
    home.release(element);
  }

  beforeEach(() => vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440));
  afterEach(() => {
    for (const stop of stops.splice(0)) stop();
    for (const element of made.splice(0)) element.remove();
    Reflect.deleteProperty(document, 'fonts');
    vi.restoreAllMocks();
  });

  it('takes where a toolbar stands as where it was put the first time it is settled', () => {
    const home = new ToolbarHome();
    const element = bar(300, 1300);

    home.settle(element);
    expect(element.style.left).toBe('132px');

    widen(element, 1000);
    home.settle(element);
    expect(element.style.left).toBe('300px');
  });

  it('puts a toolbar that stands nowhere yet in the middle of the window', () => {
    const home = new ToolbarHome();
    const element = bar(null, 1000);

    home.settle(element);

    expect(element.style.left).toBe('220px');
  });

  it('moves a toolbar in while it is too wide for where it was put, and back once it fits there again', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.settle(element);

    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('132px');

    widen(element, 1000);
    home.settle(element);
    expect(element.style.left).toBe('206px');
  });

  it('takes where a hand moves a toolbar to as where it was put from then on', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.settle(element);

    drag(home, element, 40);
    widen(element, 1300);
    home.settle(element);
    widen(element, 1000);
    home.settle(element);

    expect(element.style.left).toBe('40px');
  });

  it('draws a toolbar let go against the edge in from it at once, not when something else next has it settled', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.settle(element);

    drag(home, element, 0);

    expect(element.style.left).toBe('8px');
  });

  it('keeps where a toolbar was put when it is pressed and let go where it stands, drawn moved in', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1300);
    home.settle(element);
    expect(element.style.left).toBe('132px');

    home.hold(element);
    home.release(element);
    widen(element, 1000);
    home.settle(element);

    expect(element.style.left).toBe('206px');
  });

  it('leaves a toolbar where the hand has it, and places it by what it holds as soon as it is let go', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.settle(element);

    home.hold(element);
    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('206px');

    home.release(element);
    expect(element.style.left).toBe('132px');
  });

  it('writes the names that fit before it places a toolbar, and places it by the width that leaves it', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1300);
    const names = [90, 120].map((width) => {
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      name.getBoundingClientRect = () => ({ width }) as DOMRect;
      element.appendChild(name);
      return name;
    });
    const hiddenWidth = () =>
      names.filter((name) => name.hidden).reduce((sum, name) => sum + name.getBoundingClientRect().width, 0);
    element.getBoundingClientRect = () => ({ width: 1300 }) as DOMRect;
    Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => 1300 - hiddenWidth() });

    home.settle(element);

    expect(names.map((name) => name.hidden)).toEqual([true, true]);
    expect(element.style.left).toBe('206px');
  });

  describe('following a toolbar', () => {
    const changed = () => new Promise<void>((done) => setTimeout(done));

    function followed(): { home: ToolbarHome; element: HTMLElement; settled: ReturnType<typeof vi.spyOn> } {
      const home = new ToolbarHome();
      const element = bar(206, 1000);
      const label = document.createElement('span');
      label.textContent = 'ruler';
      element.appendChild(label);
      return { home, element, settled: vi.spyOn(home, 'settle') };
    }

    function follow(home: ToolbarHome, element: HTMLElement): () => void {
      const stop = home.follow(element);
      stops.push(stop);
      return stop;
    }

    it('settles it at once, and again when a tool is added or what one is called changes', async () => {
      const { home, element, settled } = followed();
      follow(home, element);
      expect(settled).toHaveBeenCalledTimes(1);

      element.appendChild(document.createElement('button'));
      await changed();
      expect(settled).toHaveBeenCalledTimes(2);

      element.querySelector('span')!.firstChild!.nodeValue = 'Lineal';
      await changed();
      expect(settled).toHaveBeenCalledTimes(3);
    });

    it('settles it again as the window is made wider or narrower', () => {
      const { home, element, settled } = followed();
      follow(home, element);

      window.dispatchEvent(new Event('resize'));

      expect(settled).toHaveBeenCalledTimes(2);
    });

    it('settles it again once the fonts have arrived, where the browser says when that is', async () => {
      Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } });
      const { home, element, settled } = followed();
      follow(home, element);

      await changed();

      expect(settled).toHaveBeenCalledTimes(2);
    });

    it('is not set off by its own hiding of a name or moving of the bar', async () => {
      const { home, element, settled } = followed();
      follow(home, element);

      element.querySelector('span')!.hidden = true;
      element.style.left = '12px';
      await changed();

      expect(settled).toHaveBeenCalledTimes(1);
    });

    it('stops once it is told to', async () => {
      const { home, element, settled } = followed();
      follow(home, element)();

      element.appendChild(document.createElement('button'));
      window.dispatchEvent(new Event('resize'));
      await changed();

      expect(settled).toHaveBeenCalledTimes(1);
    });

    it('draws a toolbar brought back after being taken off the screen where it was put, not where it was last drawn', () => {
      const { home, element } = followed();
      follow(home, element)();
      widen(element, 1300);
      home.settle(element);
      expect(element.style.left).toBe('132px');

      const again = bar(null, 1000);
      follow(home, again);

      expect(again.style.left).toBe('206px');
    });

    it('takes a toolbar that left the screen in a hand as in no hand when it is brought back', () => {
      const { home, element } = followed();
      follow(home, element)();
      home.hold(element);

      const again = bar(null, 1300);
      follow(home, again);

      expect(again.style.left).toBe('132px');
    });
  });
});
