import { ToolbarHome, toolbarLeft, toolbarRoom } from '@axe/ui/toolbar-home';
import { BUTTON_NAME_MARK } from '@axe/ui/toolbar-names';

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

describe('toolbarRoom', () => {
  it('is the window less a gap at each side, and no more than a bar may be on a wide one', () => {
    expect(toolbarRoom(1000)).toBe(984);
    expect(toolbarRoom(1440)).toBe(1100);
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

  it('writes the names that fit before it places a toolbar, and places it by the width that leaves it', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1300);
    const names = [90, 120].map((width) => {
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      Object.defineProperty(name, 'offsetWidth', { configurable: true, get: () => width });
      element.appendChild(name);
      return name;
    });
    Object.defineProperty(element, 'offsetWidth', {
      configurable: true,
      get: () => 1300 - names.filter((name) => name.hidden).reduce((sum, name) => sum + name.offsetWidth, 0),
    });
    home.note(element);

    home.settle(element);

    expect(names.map((name) => name.hidden)).toEqual([true, true]);
    expect(element.style.left).toBe('206px');
  });

  it('leaves a toolbar where the hand has it, and places it again once it is let go', () => {
    const home = new ToolbarHome();
    const element = bar(206, 1000);
    home.note(element);

    home.hold();
    element.style.left = '700px';
    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('700px');

    element.style.left = '40px';
    home.note(element);
    home.settle(element);
    expect(element.style.left).toBe('40px');
  });

  describe('following a toolbar', () => {
    const made: HTMLElement[] = [];
    const changed = () => new Promise<void>((done) => setTimeout(done));

    function followed(): { home: ToolbarHome; element: HTMLElement; settled: ReturnType<typeof vi.spyOn> } {
      const home = new ToolbarHome();
      const element = bar(206, 1000);
      const label = document.createElement('span');
      label.textContent = 'ruler';
      element.appendChild(label);
      document.body.appendChild(element);
      made.push(element);
      return { home, element, settled: vi.spyOn(home, 'settle') };
    }

    afterEach(() => {
      for (const element of made.splice(0)) element.remove();
    });

    it('settles it at once, and again when a tool is added or what one is called changes', async () => {
      const { home, element, settled } = followed();
      const stop = home.follow(element);
      expect(settled).toHaveBeenCalledTimes(1);

      element.appendChild(document.createElement('button'));
      await changed();
      expect(settled).toHaveBeenCalledTimes(2);

      element.querySelector('span')!.firstChild!.nodeValue = 'Lineal';
      await changed();
      expect(settled).toHaveBeenCalledTimes(3);
      stop();
    });

    it('settles it again as the window is made wider or narrower', () => {
      const { home, element, settled } = followed();
      const stop = home.follow(element);

      window.dispatchEvent(new Event('resize'));

      expect(settled).toHaveBeenCalledTimes(2);
      stop();
    });

    it('is not set off by its own hiding of a name or moving of the bar', async () => {
      const { home, element, settled } = followed();
      const stop = home.follow(element);

      element.querySelector('span')!.hidden = true;
      element.style.left = '12px';
      await changed();

      expect(settled).toHaveBeenCalledTimes(1);
      stop();
    });

    it('stops once it is told to', async () => {
      const { home, element, settled } = followed();
      home.follow(element)();

      element.appendChild(document.createElement('button'));
      window.dispatchEvent(new Event('resize'));
      await changed();

      expect(settled).toHaveBeenCalledTimes(1);
    });
  });
});
