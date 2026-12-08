import { TestBed } from '@angular/core/testing';
import { SPREAD_GAP_PX } from '@axe/domain/ui/tool-spread';
import { dockStandIns } from '@axe/testing/docked-stand-ins';
import { DOCKED_TOOL_ATTRIBUTE } from '@axe/ui/directives/tool-dock.directive';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import { DRAGGED_ATTRIBUTE, PUT_BY_HAND_ATTRIBUTE, TABLE_ANCHOR_ATTRIBUTE } from '@axe/ui/tool-spread-marks';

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
      const down = Number.parseFloat(element.style.translate.split(' ')[1] ?? '') || 0;
      return new DOMRect(left, top + down, width, height);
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

  it('waits on no frame while nothing is docked and no tool is drawn moved', () => {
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
});
