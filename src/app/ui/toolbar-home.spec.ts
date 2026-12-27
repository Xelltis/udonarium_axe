import { DOCK_ISLAND_GAP_PX, NO_DOCK_COLUMNS, type TableRange, tableRangeOf } from '@axe/domain/ui/panel-dock';
import { BUTTON_NAME_MARK } from '@axe/ui/components/icon-button/icon-button.component';
import { NAME_LEFT_OUT } from '@axe/ui/toolbar-fit';
import {
  toolbarFirstTop,
  ToolbarHome,
  toolbarLeft,
  toolbarRoom,
  toolbarRoomAtTop,
  type ToolbarStand,
  toolbarTop,
} from '@axe/ui/toolbar-home';

/** A window 1440 wide with nothing docked beside the table. */
const WHOLE = { left: 0, right: 1440, top: 0, bottom: 0 };

/** The table's part of the window as it is, with nothing docked. */
const wholeWindow = (): TableRange =>
  tableRangeOf({ width: window.innerWidth, height: window.innerHeight }, NO_DOCK_COLUMNS);

describe('toolbarLeft', () => {
  it('leaves a toolbar that fits where it was put', () => {
    expect(toolbarLeft(206, 1000, WHOLE)).toBe(206);
  });

  it('moves one too wide for where it was put in by as little as leaves a gap at the side', () => {
    expect(toolbarLeft(206, 1300, WHOLE)).toBe(132);
    expect(toolbarLeft(1141, 300, WHOLE)).toBe(1132);
  });

  it('keeps the same gap for one put against the very edge', () => {
    expect(toolbarLeft(0, 300, WHOLE)).toBe(8);
    expect(toolbarLeft(1140, 300, WHOLE)).toBe(1132);
  });

  it('keeps a gap from the left edge for one as wide as the window allows, or put off the left', () => {
    expect(toolbarLeft(206, 1424, WHOLE)).toBe(8);
    expect(toolbarLeft(-40, 300, WHOLE)).toBe(8);
  });

  it('keeps the same gaps from panels docked at the sides', () => {
    const docked = { left: 300, right: 1140, top: 0, bottom: 0 };
    expect(toolbarLeft(100, 300, docked)).toBe(308);
    expect(toolbarLeft(1000, 300, docked)).toBe(832);
    expect(toolbarLeft(500, 300, docked)).toBe(500);
  });
});

describe('toolbarTop', () => {
  const whole = { top: 0, bottom: 900 };

  it('leaves a toolbar where it was put down the window', () => {
    expect(toolbarTop(8, 44, whole)).toBe(8);
    expect(toolbarTop(400, 44, whole)).toBe(400);
  });

  it('draws one a band docked at the top comes over the gap below the band', () => {
    expect(toolbarTop(8, 44, { top: 200, bottom: 900 })).toBe(208);
    expect(toolbarTop(300, 44, { top: 200, bottom: 900 })).toBe(300);
  });

  it('draws one a band docked at the bottom comes over as low as it goes above the band', () => {
    expect(toolbarTop(800, 44, { top: 0, bottom: 700 })).toBe(656);
  });
});

describe('toolbarFirstTop', () => {
  it('is along the top where the toolbar fits between the corners, and under what stands in them where it does not', () => {
    expect(toolbarFirstTop(1055, { left: 0, right: 1280, width: 1280 })).toBe(8);
    expect(toolbarFirstTop(1008, { left: 0, right: 1024, width: 1024 })).toBe(68);
  });
});

describe('toolbarRoom', () => {
  it('is the window less a gap at each side, and no more than a bar may be on a wide one', () => {
    expect(toolbarRoom(1000)).toBe(984);
    expect(toolbarRoom(1920)).toBe(1280);
  });

  it('is what the corners leave between them for a bar no hand has moved', () => {
    expect(toolbarRoomAtTop(1000)).toBe(824);
    expect(toolbarRoomAtTop(1920)).toBe(1280);
  });
});

describe('ToolbarHome', () => {
  const made: HTMLElement[] = [];
  const stops: (() => void)[] = [];

  /** A bar drawn `width` wide, standing nowhere yet. */
  function bar(width: number): HTMLElement {
    const element = document.createElement('div');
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
    home.hold(element, new Event('mousedown'));
    element.style.left = `${left}px`;
    home.release(element);
  }

  /** A bar `width` wide that a hand has put at `left`. */
  function put(left: number, width: number): { home: ToolbarHome; element: HTMLElement } {
    const home = new ToolbarHome(wholeWindow);
    const element = bar(width);
    home.settle(element);
    drag(home, element, left);
    return { home, element };
  }

  /** A bar `width` wide, settled where nobody has moved it, whose widest lineup is as wide as `widest` says. */
  function growing(width: number, widest: () => number): { home: ToolbarHome; element: HTMLElement } {
    const toGrow = (element: HTMLElement): number => widest() - element.offsetWidth;
    const home = new ToolbarHome(wholeWindow, () => 'afloat', null, toGrow);
    const element = bar(width);
    home.settle(element);
    return { home, element };
  }

  beforeEach(() => vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440));
  afterEach(() => {
    for (const stop of stops.splice(0)) stop();
    for (const element of made.splice(0)) element.remove();
    Reflect.deleteProperty(document, 'fonts');
    vi.restoreAllMocks();
  });

  it('puts a toolbar nobody has moved in the middle of the window, and keeps it where that was as it grows', () => {
    const home = new ToolbarHome(wholeWindow);
    const element = bar(1000);

    home.settle(element);
    expect(element.style.left).toBe('220px');

    widen(element, 1100);
    home.settle(element);
    expect(element.style.left).toBe('220px');
  });

  it('stands a toolbar nobody has moved along the very top, clear of both corners, however wide it is', () => {
    const home = new ToolbarHome(wholeWindow);
    const element = bar(700);
    home.settle(element);
    expect(element.style.top).toBe('8px');

    widen(element, 1264);
    home.settle(element);
    expect([element.style.left, element.style.top]).toEqual(['88px', '8px']);
  });

  it('puts one in the middle by the width it may grow to, and leaves it there on every lineup', () => {
    const { home, element } = growing(700, () => 1000);
    expect(element.style.left).toBe('220px');

    for (const width of [1000, 500, 900]) {
      widen(element, width);
      home.settle(element);
      expect(element.style.left).toBe('220px');
    }
  });

  it('moves one left once where what comes to stand on every lineup leaves the widest no room, and leaves it there', () => {
    let widest = 1000;
    const { home, element } = growing(700, () => widest);

    widest = 1200;
    widen(element, 900);
    home.settle(element);
    expect(element.style.left).toBe('152px');

    for (const width of [1200, 900, 700]) {
      widen(element, width);
      home.settle(element);
      expect(element.style.left).toBe('152px');
    }
  });

  it('counts one that has something left out as wanting all the room there is', () => {
    const home = new ToolbarHome(
      wholeWindow,
      () => 'afloat',
      null,
      () => 0
    );
    const element = bar(900);
    const name = document.createElement('span');
    name.setAttribute(BUTTON_NAME_MARK, '');
    element.appendChild(name);
    element.getBoundingClientRect = () => ({ width: name.hasAttribute(NAME_LEFT_OUT) ? 900 : 1300 }) as DOMRect;

    home.settle(element);

    expect(element.style.left).toBe('88px');
  });

  it('stands one too wide for even its last tools between the corners under them, over the whole width', () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(600);
    const home = new ToolbarHome(wholeWindow);
    const element = bar(560);

    home.settle(element);

    expect([element.style.left, element.style.top]).toEqual(['20px', '68px']);
  });

  it('puts a toolbar first where a hand last put it in this browser, and moved in from there as it must be', () => {
    const home = new ToolbarHome(wholeWindow, () => 'afloat', { left: 206, top: 300 });
    const element = bar(1000);

    home.settle(element);
    expect([element.style.left, element.style.top]).toEqual(['206px', '300px']);

    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('132px');
  });

  it('moves a toolbar in while it is too wide for where it was put, and back once it fits there again', () => {
    const { home, element } = put(206, 1000);

    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('132px');

    widen(element, 1000);
    home.settle(element);
    expect(element.style.left).toBe('206px');
  });

  it('takes where a hand moves a toolbar to as where it was put from then on', () => {
    const { home, element } = put(206, 1000);

    drag(home, element, 40);
    widen(element, 1300);
    home.settle(element);
    widen(element, 1000);
    home.settle(element);

    expect(element.style.left).toBe('40px');
  });

  it('keeps a hand holding a toolbar followed again as the room it has changes, and takes where it was let go', () => {
    const home = new ToolbarHome(wholeWindow);
    const element = bar(1000);
    stops.push(home.follow(element));

    home.hold(element, new Event('mousedown'));
    stops.push(home.follow(element));
    element.style.left = '40px';
    element.style.top = '300px';
    home.release(element);

    expect([element.style.left, element.style.top]).toEqual(['40px', '300px']);
  });

  it('lets go of a toolbar drawn as another element, which is settled where it was put', () => {
    const home = new ToolbarHome(wholeWindow);
    const first = bar(1000);
    stops.push(home.follow(first));
    home.hold(first, new Event('mousedown'));

    const again = bar(1000);
    stops.push(home.follow(again));
    again.style.left = '40px';
    home.release(again);

    expect(again.style.left).toBe('220px');
  });

  it('draws a toolbar let go against the edge in from it as it is let go', () => {
    const { home, element } = put(206, 1000);

    drag(home, element, 0);

    expect(element.style.left).toBe('8px');
  });

  describe('beside panels docked at the sides', () => {
    /** How far in from a docked column or band the table begins: the gaps either side of its island. */
    const GAPS = 2 * DOCK_ISLAND_GAP_PX;
    let columns = NO_DOCK_COLUMNS;
    const docked = (): TableRange => tableRangeOf({ width: window.innerWidth, height: window.innerHeight }, columns);

    afterEach(() => (columns = NO_DOCK_COLUMNS));

    it('puts a toolbar nobody has moved in the middle of the table', () => {
      columns = { left: 300, right: 0, top: 0, bottom: 0 };
      const home = new ToolbarHome(docked);
      const element = bar(300);

      home.settle(element);

      const table = docked();
      expect(element.style.left).toBe(`${(table.left + table.right - 300) / 2}px`);
    });

    it('draws a toolbar in from panels docked over where it was put, and back there once they are gone', () => {
      const home = new ToolbarHome(docked);
      const element = bar(300);
      home.settle(element);
      drag(home, element, 100);

      columns = { left: 300, right: 0, top: 0, bottom: 0 };
      home.settle(element);
      expect(element.style.left).toBe(`${300 + GAPS + 8}px`);

      columns = NO_DOCK_COLUMNS;
      home.settle(element);
      expect(element.style.left).toBe('100px');
    });

    it('draws a toolbar down out of a band docked at the top, and back where it was put once the band is gone', () => {
      const home = new ToolbarHome(docked);
      const element = bar(300);
      home.settle(element);
      expect(element.style.top).toBe('8px');

      columns = { left: 0, right: 0, top: 200, bottom: 0 };
      home.settle(element);
      expect(element.style.top).toBe(`${200 + GAPS + 8}px`);

      home.hold(element, new Event('mousedown'));
      home.release(element);
      columns = NO_DOCK_COLUMNS;
      home.settle(element);
      expect(element.style.top).toBe('8px');
    });

    it('takes where a hand moves a toolbar down the window to as where it was put from then on', () => {
      const home = new ToolbarHome(docked);
      const element = bar(300);
      home.settle(element);

      home.hold(element, new Event('mousedown'));
      element.style.top = '300px';
      home.release(element);
      columns = { left: 0, right: 0, top: 200, bottom: 0 };
      home.settle(element);
      columns = NO_DOCK_COLUMNS;
      home.settle(element);

      expect(element.style.top).toBe('300px');
    });

    it('writes only the names that fit in the table, rather than in the window', () => {
      columns = { left: 400, right: 400, top: 0, bottom: 0 };
      const home = new ToolbarHome(docked);
      const element = bar(700);
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      name.getBoundingClientRect = () => ({ width: 90 }) as DOMRect;
      element.appendChild(name);
      element.getBoundingClientRect = () => ({ width: 700 }) as DOMRect;

      home.settle(element);

      expect(name.hasAttribute(NAME_LEFT_OUT)).toBe(true);
    });
  });

  it.each([0, 1, -3])(
    'keeps where a toolbar was put when it is pressed and let go %ipx from where it stands, drawn moved in',
    (slip) => {
      const { home, element } = put(206, 1300);
      expect(element.style.left).toBe('132px');

      drag(home, element, 132 + slip);
      expect(element.style.left).toBe('132px');
      widen(element, 1000);
      home.settle(element);

      expect(element.style.left).toBe('206px');
    }
  );

  it('takes a toolbar moved a little further than a press slips as put there', () => {
    const { home, element } = put(206, 1000);

    drag(home, element, 210);

    expect(element.style.left).toBe('210px');
  });

  it('leaves a toolbar where the hand has it, and places it by what it holds as soon as it is let go', () => {
    const { home, element } = put(206, 1000);

    home.hold(element, new Event('mousedown'));
    widen(element, 1300);
    home.settle(element);
    expect(element.style.left).toBe('206px');

    home.release(element);
    expect(element.style.left).toBe('132px');
  });

  it.each([
    [10, 206],
    [20, 152],
  ])(
    'gives a finger more room than a mouse before a press of a toolbar counts as moving it: let go %ipx off, it was put at %i',
    (slip, putAt) => {
      const { home, element } = put(206, 1300);
      expect(element.style.left).toBe('132px');

      home.hold(element, new Event('touchstart'));
      element.style.left = `${132 + slip}px`;
      home.release(element);
      expect(element.style.left).toBe('132px');
      widen(element, 1000);
      home.settle(element);

      expect(element.style.left).toBe(`${putAt}px`);
    }
  );

  it('goes back to a mouse’s room for the hold after a finger’s', () => {
    const { home, element } = put(206, 1300);
    home.hold(element, new Event('touchstart'));
    home.release(element);

    home.hold(element, new Event('mousedown'));
    element.style.left = '142px';
    home.release(element);
    widen(element, 1000);
    home.settle(element);

    expect(element.style.left).toBe('142px');
  });

  it('writes the names that fit before it places a toolbar, and places it by the width that leaves it', () => {
    const { home, element } = put(206, 1000);
    const names = [90, 120].map((width) => {
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      name.getBoundingClientRect = () => ({ width }) as DOMRect;
      element.appendChild(name);
      return name;
    });
    const drawn = () =>
      names
        .filter((name) => name.hasAttribute(NAME_LEFT_OUT))
        .reduce((width, name) => width - name.getBoundingClientRect().width, 1450);
    element.getBoundingClientRect = () => ({ width: drawn() }) as DOMRect;
    Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => drawn() - 40 });

    home.settle(element);

    expect(names.map((name) => name.hasAttribute(NAME_LEFT_OUT))).toEqual([true, true]);
    expect(element.style.left).toBe('206px');
  });

  describe('a toolbar docked at an edge of the screen', () => {
    it('leaves a docked toolbar where docking draws it, and keeps where it was put for it to come back to', () => {
      let stand: ToolbarStand = 'afloat';
      const home = new ToolbarHome(wholeWindow, () => stand);
      const element = bar(1000);
      home.settle(element);
      drag(home, element, 206);

      stand = 'band';
      element.style.left = '0px';
      home.settle(element);
      expect(element.style.left).toBe('0px');

      stand = 'afloat';
      home.settle(element);
      expect(element.style.left).toBe('206px');
    });

    it('takes no place from a toolbar let go of to be docked, nor from a docked one pressed', () => {
      let stand: ToolbarStand = 'afloat';
      const home = new ToolbarHome(wholeWindow, () => stand);
      const element = bar(1000);
      home.settle(element);
      drag(home, element, 206);

      home.hold(element, new Event('mousedown'));
      element.style.left = '2px';
      stand = 'band';
      home.release(element);
      drag(home, element, 0);
      stand = 'afloat';
      home.settle(element);

      expect(element.style.left).toBe('206px');
    });

    it('fits the names of a docked toolbar to the width it is drawn at there', () => {
      const home = new ToolbarHome(wholeWindow, () => 'band');
      const element = bar(300);
      element.style.width = '300px';
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      name.getBoundingClientRect = () => ({ width: 120 }) as DOMRect;
      element.appendChild(name);
      element.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;

      home.settle(element);

      expect(name.hasAttribute(NAME_LEFT_OUT)).toBe(true);
      expect(element.style.width).toBe('300px');
    });

    it('draws one in a column whole, however narrow the column', () => {
      const home = new ToolbarHome(wholeWindow, () => 'column');
      const element = bar(300);
      const name = document.createElement('span');
      name.setAttribute(BUTTON_NAME_MARK, '');
      name.setAttribute(NAME_LEFT_OUT, '');
      element.appendChild(name);
      element.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;

      home.settle(element);

      expect(name.hasAttribute(NAME_LEFT_OUT)).toBe(false);
    });
  });

  describe('following a toolbar', () => {
    const changed = () => new Promise<void>((done) => setTimeout(done));

    function followed(): { home: ToolbarHome; element: HTMLElement; settled: ReturnType<typeof vi.spyOn> } {
      const { home, element } = put(206, 1000);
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

      const again = bar(1000);
      follow(home, again);

      expect(again.style.left).toBe('206px');
    });

    it('takes a toolbar that left the screen in a hand as in no hand when it is brought back', () => {
      const { home, element } = followed();
      follow(home, element)();
      home.hold(element, new Event('mousedown'));

      const again = bar(1300);
      follow(home, again);

      expect(again.style.left).toBe('132px');
    });

    describe('while the font of its icons is on the way', () => {
      let arrived: boolean;
      let fonts: EventTarget & { check: (font: string) => boolean };

      /** A bar holding one icon, measured `early` px wide until the font arrives and `late` px after. */
      function withIcon(early: number, late: number): HTMLElement {
        const element = bar(early);
        Object.defineProperty(element, 'offsetWidth', { configurable: true, get: () => (arrived ? late : early) });
        const icon = document.createElement('i');
        icon.className = 'material-icons';
        element.appendChild(icon);
        return element;
      }

      function arrive(): void {
        arrived = true;
        fonts.dispatchEvent(new Event('loadingdone'));
      }

      let asked: string[];

      beforeEach(() => {
        arrived = false;
        asked = [];
        fonts = Object.assign(new EventTarget(), {
          check: (font: string) => {
            asked.push(font);
            return arrived;
          },
        });
        Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
      });

      it('asks after the font its icons are drawn in, by its size and its family', () => {
        const element = withIcon(1400, 1000);
        const icon = element.querySelector<HTMLElement>('.material-icons')!;
        icon.style.fontSize = '20px';
        icon.style.fontFamily = "'Material Icons'";

        follow(new ToolbarHome(wholeWindow), element);

        expect(asked.at(-1)).toMatch(/^20px ['"]Material Icons['"]$/);
      });

      it('fits and places a toolbar a hand has moved again as the font arrives, where the hand put it', () => {
        const home = new ToolbarHome(wholeWindow);
        const element = withIcon(1400, 1000);
        follow(home, element);
        drag(home, element, 300);
        expect(element.style.left).toBe('32px');

        arrive();

        expect(element.style.left).toBe('300px');
      });

      it('puts a toolbar nobody has moved in the middle again once the font has arrived', () => {
        const home = new ToolbarHome(wholeWindow);
        const element = withIcon(1400, 1000);
        follow(home, element);
        expect(element.style.left).toBe('20px');

        arrive();

        expect(element.style.left).toBe('220px');
      });

      it('leaves a toolbar a hand has moved since where the hand put it', () => {
        const home = new ToolbarHome(wholeWindow);
        const element = withIcon(1400, 1000);
        follow(home, element);
        drag(home, element, 12);

        arrive();

        expect(element.style.left).toBe('12px');
      });

      it('leaves a toolbar first measured with the font there where it is, when some other font arrives', () => {
        arrived = true;
        const home = new ToolbarHome(wholeWindow);
        const element = withIcon(1000, 1000);
        follow(home, element);
        widen(element, 1100);

        fonts.dispatchEvent(new Event('loadingdone'));

        expect(element.style.left).toBe('220px');
      });

      it('no longer listens for fonts once it is told to stop', () => {
        const home = new ToolbarHome(wholeWindow);
        const element = withIcon(1400, 1000);
        follow(home, element)();

        arrive();

        expect(element.style.left).toBe('20px');
      });
    });
  });
});
