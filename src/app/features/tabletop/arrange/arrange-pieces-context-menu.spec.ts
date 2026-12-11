import {
  ArrangePiecesMenuState,
  buildArrangePiecesMenu,
} from '@axe/features/tabletop/arrange/arrange-pieces-context-menu';

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key);

function state(more: Partial<ArrangePiecesMenuState> = {}): ArrangePiecesMenuState {
  return { canArrange: true, selected: 0, canArrangeAll: false, overlapping: 0, ...more };
}

function hands() {
  return {
    arrangeSelected: vi.fn<() => void>(),
    arrangeAll: vi.fn<() => void>(),
    shiftApart: vi.fn<() => void>(),
  };
}

describe('buildArrangePiecesMenu', () => {
  it('offers lining up the pieces chosen once two or more are, saying how many', () => {
    expect(buildArrangePiecesMenu(state({ selected: 1 }), hands(), t)).toEqual([]);

    const doing = hands();
    const [entry] = buildArrangePiecesMenu(state({ selected: 5 }), doing, t);
    expect(entry.name).toBe('feature.tabletop.arrange.selected:{"count":5}');
    entry.action!();
    expect(doing.arrangeSelected).toHaveBeenCalledOnce();
  });

  it('offers lining up the whole table to the master alone', () => {
    const doing = hands();
    const entries = buildArrangePiecesMenu(state({ canArrangeAll: true }), doing, t);
    expect(entries.map((entry) => entry.name)).toEqual(['feature.tabletop.arrange.all']);
    entries[0].action!();
    expect(doing.arrangeAll).toHaveBeenCalledOnce();
  });

  it('offers shifting pieces apart only where some overlap', () => {
    expect(buildArrangePiecesMenu(state({ overlapping: 0 }), hands(), t)).toEqual([]);

    const doing = hands();
    const entries = buildArrangePiecesMenu(state({ overlapping: 2 }), doing, t);
    expect(entries.map((entry) => entry.name)).toEqual(['feature.tabletop.arrange.shift']);
    entries[0].action!();
    expect(doing.shiftApart).toHaveBeenCalledOnce();
  });

  it('lists the three in order where all of them would do something', () => {
    const entries = buildArrangePiecesMenu(state({ selected: 3, canArrangeAll: true, overlapping: 1 }), hands(), t);
    expect(entries.map((entry) => entry.name)).toEqual([
      'feature.tabletop.arrange.selected:{"count":3}',
      'feature.tabletop.arrange.all',
      'feature.tabletop.arrange.shift',
    ]);
  });

  it('offers a guest nothing at all', () => {
    expect(
      buildArrangePiecesMenu(state({ canArrange: false, selected: 3, canArrangeAll: true, overlapping: 1 }), hands(), t)
    ).toEqual([]);
  });
});
