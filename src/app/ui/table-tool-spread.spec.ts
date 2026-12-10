import { TestBed } from '@angular/core/testing';
import { SPREAD_GAP_PX } from '@axe/domain/ui/tool-spread';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { DOCKED_TOOL_ATTRIBUTE } from '@axe/ui/directives/tool-dock.directive';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import {
  DRAGGED_ATTRIBUTE,
  PUT_BY_HAND_ATTRIBUTE,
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

  it('moves nothing while nothing is docked, and draws back up what it moved once the panels are gone', () => {
    dockStandIns({ right: 660 });
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50, 300, 100);
    spread.spread();

    dockStandIns({});
    TestBed.tick();
    spread.spread();

    expect(drawnIn.style.translate).toBe('');
  });

  it('leaves out a tool docked at an edge and one being dragged', () => {
    dockStandIns({ right: 660 });
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const docked = tool(0, 50, 300, 100, DOCKED_TOOL_ATTRIBUTE);
    const dragged = tool(0, 50, 300, 100, DRAGGED_ATTRIBUTE);

    spread.spread();

    expect(docked.style.translate).toBe('');
    expect(dragged.style.translate).toBe('');
  });

  it('reads where a tool it has moved stands from below the moving, so that spreading again moves it no further', () => {
    dockStandIns({ right: 660 });
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50, 300, 100);

    spread.spread();
    spread.spread();

    expect(drawnIn.style.translate).toBe(`0px ${100 + SPREAD_GAP_PX - 50}px`);
  });

  it('draws a tool moved by whole pixels, however far a fraction of a pixel puts it', () => {
    dockStandIns({ right: 660 });
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    const drawnIn = tool(0, 50.25, 300, 100);

    spread.spread();

    expect(drawnIn.style.translate).toBe(`0px ${Math.round(100 + SPREAD_GAP_PX - 50.25)}px`);
  });

  it('waits on no frame while nothing is docked, no panel stands and no tool is drawn moved', () => {
    vi.useFakeTimers();
    tool(0, 0, 300, 100, PUT_BY_HAND_ATTRIBUTE);
    tool(0, 50, 300, 100);

    expect(vi.getTimerCount()).toBe(0);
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
      expect(spread.toolbars()).toEqual([
        { id: expect.any(Number), left: 100, top: 60, width: 600, height: 46, fixed: false },
      ]);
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
