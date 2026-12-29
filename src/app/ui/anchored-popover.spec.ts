import { AnchoredPopover, fitPopover } from '@axe/ui/anchored-popover';

describe('placing a popover against what it hangs off', () => {
  const view = { width: 1000, height: 800 };
  const fit = { width: 300, minHeight: 176 };

  function anchor(top: number, height = 20, left = 400, width = 40): DOMRect {
    return { top, bottom: top + height, left, right: left + width, width, height } as DOMRect;
  }

  it('opens downward where the room below is the greater', () => {
    const placed = fitPopover(anchor(100), fit, view, 200);

    expect(placed.opensUpward).toBe(false);
    expect(placed.top).toBe(126);
  });

  it('opens upward where the room above is the greater', () => {
    const placed = fitPopover(anchor(700), fit, view, 200);

    expect(placed.opensUpward).toBe(true);
    expect(placed.top).toBe(700 - 6 - 200);
  });

  it('opens upward wherever it fits there when asked to, as at the foot of the screen', () => {
    const view = { width: 800, height: 600 };
    const nearTop = new DOMRect(100, 150, 40, 20);
    expect(fitPopover(nearTop, { width: 200, minHeight: 40, prefer: 'up' }, view, 120).opensUpward).toBe(true);
    expect(fitPopover(nearTop, { width: 200, minHeight: 40 }, view, 120).opensUpward).toBe(false);
    const atTop = new DOMRect(100, 30, 40, 20);
    expect(fitPopover(atTop, { width: 200, minHeight: 40, prefer: 'up' }, view, 120).opensUpward).toBe(false);
  });

  it('opens downward wherever it fits there when asked to, and upward only where it does not', () => {
    const down = { width: 200, minHeight: 40, prefer: 'down' } as const;
    expect(fitPopover(anchor(500), down, view, 200).opensUpward).toBe(false);
    expect(fitPopover(anchor(500), { width: 200, minHeight: 40 }, view, 200).opensUpward).toBe(true);
    expect(fitPopover(anchor(700), down, view, 200).opensUpward).toBe(true);
    expect(fitPopover(anchor(100), down, view, 900).opensUpward).toBe(false);
    expect(fitPopover(anchor(500), { ...down, mostHeight: 220 }, view, 900).opensUpward).toBe(false);
  });

  it('sits centred on what it hangs off', () => {
    expect(fitPopover(anchor(100), fit, view, 200).left).toBe(400 + 20 - 150);
  });

  it('lines up with the left edge where it is asked to', () => {
    expect(fitPopover(anchor(100), { ...fit, align: 'start' }, view, 200).left).toBe(400);
  });

  it('lines up with the right edge where it is asked to', () => {
    expect(fitPopover(anchor(100), { ...fit, align: 'end' }, view, 200).left).toBe(400 + 40 - 300);
  });

  it('keeps a margin from the edges of the window', () => {
    expect(fitPopover(anchor(100, 20, 0, 10), fit, view, 200).left).toBe(8);
    expect(fitPopover(anchor(100, 20, 995, 5), fit, view, 200).left).toBe(1000 - 300 - 8);
  });

  it('narrows to the window rather than hanging off it', () => {
    expect(fitPopover(anchor(100), fit, { width: 240, height: 800 }, 200).width).toBe(224);
  });

  it('stands no higher than it is to by what is in it, near what it hangs off all the same', () => {
    const fit = { width: 200, minHeight: 100, mostHeight: 300 };
    const placed = fitPopover(new DOMRect(400, 700, 50, 20), fit, { width: 1000, height: 800 }, 900);

    expect(placed.maxHeight).toBe(300);
    expect(placed.top + 300).toBe(694);
  });

  it('is never given less height than it says it needs', () => {
    expect(fitPopover(anchor(380, 20), fit, { width: 1000, height: 420 }, 200).maxHeight).toBe(366);
    expect(fitPopover(anchor(200, 20), fit, { width: 1000, height: 240 }, 200).maxHeight).toBe(186);
  });
});

describe('a popover that hangs off something on the page', () => {
  let anchor: HTMLElement;
  let popover: HTMLElement;
  let held: AnchoredPopover;

  beforeEach(() => {
    anchor = document.createElement('div');
    popover = document.createElement('div');
    anchor.appendChild(popover);
    document.body.appendChild(anchor);
    popover.showPopover = () => undefined;
    popover.hidePopover = () => undefined;
    held = new AnchoredPopover(
      () => anchor,
      () => popover,
      { width: 200, minHeight: 100 }
    );
  });

  afterEach(() => {
    held.destroy();
    anchor.remove();
  });

  it('opens on being asked, and shuts on being asked again', () => {
    expect(held.toggle()).toBe(true);
    expect(held.isOpen()).toBe(true);
    expect(popover.style.display).toBe('flex');

    expect(held.toggle()).toBe(false);
    expect(held.isOpen()).toBe(false);
    expect(popover.style.display).toBe('');
  });

  it('stacks what is in it, whatever the one who wrote it left unsaid', () => {
    held.show();

    expect(popover.style.flexDirection).toBe('column');
  });

  it('shuts on a press outside it', () => {
    held.show();

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(held.isOpen()).toBe(false);
  });

  it('stands open through a press inside it', () => {
    held.show();

    popover.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(held.isOpen()).toBe(true);
  });

  it('stands open through a press inside it where it hangs off a button beside it', () => {
    const button = document.createElement('button');
    const beside = document.createElement('div');
    beside.showPopover = () => undefined;
    beside.hidePopover = () => undefined;
    document.body.append(button, beside);
    const apart = new AnchoredPopover(
      () => button,
      () => beside,
      { width: 200, minHeight: 100 }
    );
    apart.show();

    beside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(apart.isOpen()).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(apart.isOpen()).toBe(false);
    apart.destroy();
    button.remove();
    beside.remove();
  });

  it('shuts on Escape, and stands through any other key', () => {
    held.show();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(held.isOpen()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(held.isOpen()).toBe(false);
  });

  it('opens nothing in a browser that cannot open one', () => {
    const cannot = new AnchoredPopover(
      () => anchor,
      () => document.createElement('div'),
      { width: 200, minHeight: 100 }
    );

    expect(cannot.toggle()).toBe(false);
    expect(cannot.isOpen()).toBe(false);
  });

  it('stops listening once it is done away with', () => {
    held.show();
    held.destroy();

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(held.isOpen()).toBe(true);
  });
});
