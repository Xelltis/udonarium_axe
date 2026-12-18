import { TestBed } from '@angular/core/testing';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { SPREAD_GAP_PX } from '@axe/domain/ui/tool-spread';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import {
  DRAGGED_ATTRIBUTE,
  PUT_BY_HAND_ATTRIBUTE,
  SPREAD_LEAST_ATTRIBUTE,
  SPREAD_SCROLL_ATTRIBUTE,
  TABLE_ANCHOR_ATTRIBUTE,
  TOOLBAR_ATTRIBUTE,
} from '@axe/ui/tool-spread-marks';

describe('TableToolSpread', () => {
  let spread: TableToolSpread;
  const tools: HTMLElement[] = [];
  const letGo: (() => void)[] = [];

  beforeEach(() => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(900);
    spread = TestBed.inject(TableToolSpread);
  });

  afterEach(() => {
    letGo.splice(0).forEach((off) => off());
    tools.splice(0).forEach((tool) => tool.remove());
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.docking);
  });

  /** A tool standing where the directives placing it drew it, drawn as the spreading moves it. */
  function tool(left: number, top: number, width: number, height: number, ...marks: string[]): HTMLElement {
    const element = document.createElement('div');
    for (const mark of marks) element.setAttribute(mark, '');
    Object.defineProperty(element, 'offsetWidth', { value: width });
    Object.defineProperty(element, 'offsetHeight', { value: height });
    vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => {
      const [across = 0, down = 0] = element.style.translate.split(' ').map((part) => Number.parseFloat(part) || 0);
      return new DOMRect(left + across, top + down, width, height);
    });
    document.body.append(element);
    tools.push(element);
    letGo.push(spread.register(element));
    return element;
  }

  it('draws a tool down past the menu button it was drawn over while panels are docked', () => {
    dockStandIns({ right: 660 });
    tool(20, 15, 56, 48, TABLE_ANCHOR_ATTRIBUTE);
    const bar = tool(8, 8, 544, 82);

    spread.spread();

    expect(bar.style.translate).toBe(`0px ${63 + SPREAD_GAP_PX - 8}px`);
  });

  it('never moves a tool standing where a hand put it, and moves the other out of its way', () => {
    dockStandIns({ right: 660 });
    const put = tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50, 300, 100);

    spread.spread();

    expect(put.style.translate).toBe('');
    expect(drawnIn.style.translate).toBe(`0px ${100 + SPREAD_GAP_PX - 50}px`);
  });

  it('moves a tool past another with nothing docked as well, and with docking turned off in this browser', () => {
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50, 300, 100);
    spread.spread();
    expect(drawnIn.style.translate).toBe(`0px ${100 + SPREAD_GAP_PX - 50}px`);

    drawnIn.style.translate = '';
    TestBed.inject(DockingChoiceService).set(false);
    TestBed.tick();
    spread.spread();

    expect(drawnIn.style.translate).toBe(`0px ${100 + SPREAD_GAP_PX - 50}px`);
  });

  it('draws a tool back where it stands once the one it was drawn past is gone', () => {
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50, 300, 100);
    spread.spread();

    letGo.shift()!();
    spread.spread();

    expect(drawnIn.style.translate).toBe('');
  });

  it('draws a toolbar that comes over the menu across past it, and the widget it then comes over down past it', () => {
    tool(78, 12, 288, 616, TABLE_ANCHOR_ATTRIBUTE);
    const bar = tool(308, 8, 824, 46, TOOLBAR_ATTRIBUTE);
    const player = tool(1103, 40, 300, 99);

    spread.spread();

    expect(bar.style.translate).toBe(`${366 + SPREAD_GAP_PX - 308}px 0px`);
    expect(player.style.translate).toBe(`0px ${54 + SPREAD_GAP_PX - 40}px`);
    expect(spread.toolbars()).toEqual([expect.objectContaining({ left: 366 + SPREAD_GAP_PX, top: 8 })]);
  });

  it('draws a tool whose content scrolls as high as the room left below it, and as high as it stands once there is room', () => {
    tool(1000, 160, 240, 100, PUT_BY_HAND_ATTRIBUTE);
    const dock = tool(1100, 232, 136, 640);
    const drawnHigh = () => Number.parseFloat(dock.style.maxHeight) || 640;
    vi.spyOn(dock, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(1100, 232 + (Number.parseFloat(dock.style.translate.split(' ')[1]) || 0), 136, drawnHigh())
    );
    dock.setAttribute(SPREAD_LEAST_ATTRIBUTE, '160');
    const tiles = document.createElement('div');
    tiles.setAttribute(SPREAD_SCROLL_ATTRIBUTE, '');
    Object.defineProperty(tiles, 'scrollHeight', { get: () => 600 });
    Object.defineProperty(tiles, 'clientHeight', { get: () => 600 - (640 - drawnHigh()) });
    dock.append(tiles);

    spread.spread();
    spread.spread();

    expect(dock.style.translate).toBe(`0px ${260 + SPREAD_GAP_PX - 232}px`);
    expect(dock.style.maxHeight).toBe(`${900 - SPREAD_GAP_PX - 268}px`);

    letGo.shift()!();
    spread.spread();

    expect(dock.style.translate).toBe('');
    expect(dock.style.maxHeight).toBe('');
  });

  it('waits on no frame while nothing is docked, no panel stands, one tool stands alone and none is drawn moved', () => {
    vi.useFakeTimers();
    tool(0, 0, 300, 100);
    expect(vi.getTimerCount()).toBe(0);

    tool(0, 50, 300, 100);
    expect(vi.getTimerCount()).toBe(1);
    vi.useRealTimers();
  });

  it('draws a tool let go of back where it stands', () => {
    dockStandIns({ right: 660 });
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50, 300, 100);
    spread.spread();

    letGo.pop()!();

    expect(drawnIn.style.translate).toBe('');
  });
  describe('beside the panels floating over the table', () => {
    /** A panel's frame standing at a box, taking room there, watched for the tools to keep out of its way. */
    function panel(left: number, top: number, width: number, height: number, ...marks: string[]): () => void {
      const element = document.createElement('div');
      element.setAttribute('data-panel-frame', '');
      for (const mark of marks) element.setAttribute(mark, '');
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, top, width, height));
      document.body.append(element);
      tools.push(element);
      return spread.watchPanel(element);
    }

    it('draws a tool over a panel just past it, whichever way moves it least, and back once the panel goes', () => {
      const banner = tool(390, 75, 520, 56);
      const gone = panel(0, 0, 420, 300);

      spread.spread();

      expect(banner.style.translate).toBe(`${420 + SPREAD_GAP_PX - 390}px 0px`);

      gone();
      spread.spread();

      expect(banner.style.translate).toBe('');
    });

    it('draws a tool out of the way of a panel as it ends flying in, which grows it with nothing resized or restyled', () => {
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((step) => {
        step(0);
        return 0;
      });
      const banner = tool(390, 75, 520, 56);
      const frame = document.createElement('div');
      frame.setAttribute('data-panel-frame', '');
      const drawn = vi.spyOn(frame, 'getBoundingClientRect').mockReturnValue(new DOMRect(42, 30, 336, 240));
      document.body.append(frame);
      tools.push(frame);
      letGo.push(spread.watchPanel(frame));
      expect(banner.style.translate).toBe('');

      drawn.mockReturnValue(new DOMRect(0, 0, 420, 300));
      frame.append(document.createElement('div'));
      frame.firstElementChild!.dispatchEvent(new Event('animationend', { bubbles: true }));
      expect(banner.style.translate).toBe('');
      frame.dispatchEvent(new Event('animationend', { bubbles: true }));

      expect(banner.style.translate).toBe(`${420 + SPREAD_GAP_PX - 390}px 0px`);
    });

    it('leaves a tool drawn where it already stands alone, read as the browser writes the move back', () => {
      const banner = tool(390, 75, 520, 56);
      panel(0, 0, 420, 300);
      spread.spread();
      banner.style.translate = `${420 + SPREAD_GAP_PX - 390}px`;
      const writes = new MutationObserver(() => {});
      writes.observe(banner, { attributes: true, attributeFilter: ['style'] });

      spread.spread();

      expect(writes.takeRecords()).toEqual([]);
      writes.disconnect();
    });

    it('leaves a toolbar over a panel where it stands, and tells where it stands for the panel to make way', () => {
      const bar = tool(100, 60, 600, 46, TOOLBAR_ATTRIBUTE);
      panel(200, 80, 420, 300);

      spread.spread();

      expect(bar.style.translate).toBe('');
      expect(spread.toolbars()).toEqual([expect.objectContaining({ left: 100, top: 60, width: 600, height: 46 })]);
    });

    it('leaves out a panel docked, being dragged or taking no room', () => {
      const banner = tool(390, 75, 520, 56);
      panel(0, 0, 420, 300, 'data-panel-docked');
      panel(0, 0, 420, 300, DRAGGED_ATTRIBUTE);
      const free = document.createElement('div');
      vi.spyOn(free, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 420, 300));
      document.body.append(free);
      tools.push(free);
      letGo.push(spread.watchPanel(free));

      spread.spread();

      expect(banner.style.translate).toBe('');
    });
  });
});
