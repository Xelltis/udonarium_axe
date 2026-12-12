import {
  type DockMemory,
  dockPlaceAmong,
  NO_DOCK_MEMORY,
  orderAtSide,
  readDockMemory,
  rememberDocks,
  writeDockMemory,
} from '@axe/domain/ui/dock-memory';
import { DOCK_PLACE_MOST } from '@axe/domain/ui/panel-dock';
import { MAX_LAYOUT_TOOL_NAME } from '@axe/domain/ui/panel-layout';

const CHAT = { side: 'right', slot: 0, columnWidth: 600, shares: [0.25, 0.25, 0.5] } as const;
const BAR = { side: 'top', slot: 0 } as const;

describe('readDockMemory', () => {
  it('reads back what was written', () => {
    const memory: DockMemory = { panels: { chatWindow: CHAT }, tools: { gmToolbar: BAR } };

    expect(readDockMemory(writeDockMemory(memory))).toEqual(memory);
  });

  it.each([null, '', '{', 'null', '42', '"text"'])('remembers nothing of %j', (raw) => {
    expect(readDockMemory(raw)).toEqual(NO_DOCK_MEMORY);
  });

  it.each<[string, { panels?: object; tools?: object }]>([
    ['a panel this version does not know', { panels: { noSuchPanel: CHAT } }],
    ['a panel by a name no panel goes by', { panels: { noSuchPanel: CHAT } }],
    ['a side that is none', { panels: { chatWindow: { ...CHAT, side: 'middle' } } }],
    ['a place past any an edge is read at', { panels: { chatWindow: { ...CHAT, slot: DOCK_PLACE_MOST } } }],
    ['a tool at a place past any an edge is read at', { tools: { gmToolbar: { side: 'top', slot: DOCK_PLACE_MOST } } }],
    ['a place before the first', { tools: { gmToolbar: { side: 'left', slot: -1 } } }],
    ['a place between two', { tools: { gmToolbar: { side: 'left', slot: 0.5 } } }],
    ['a place written as empty text', { tools: { gmToolbar: { side: 'left', slot: '' } } }],
    ['a column of no width', { panels: { chatWindow: { ...CHAT, columnWidth: 0 } } }],
    ['a column whose width is empty text', { panels: { chatWindow: { ...CHAT, columnWidth: '' } } }],
    ['a tool of no name', { tools: { '': BAR } }],
    ['a tool whose name is too long', { tools: { ['x'.repeat(MAX_LAYOUT_TOOL_NAME + 1)]: BAR } }],
  ])('leaves out %s and keeps the rest', (_case, written) => {
    const raw = JSON.stringify({
      panels: { peerMenu: { ...CHAT, side: 'left' }, ...written.panels },
      tools: { miniPlayer: { side: 'bottom', slot: 0 }, ...written.tools },
    });

    expect(readDockMemory(raw)).toEqual({
      panels: { peerMenu: { ...CHAT, side: 'left' } },
      tools: { miniPlayer: { side: 'bottom', slot: 0 } },
    });
  });

  it('remembers a panel docked by the name it went by before another took it in as that one, unless that one is by its own', () => {
    const left = { ...CHAT, side: 'left' };

    expect(readDockMemory(JSON.stringify({ panels: { chohan: left } })).panels).toEqual({ minigames: left });
    expect(readDockMemory(JSON.stringify({ panels: { chohan: left, minigames: CHAT } })).panels).toEqual({
      minigames: CHAT,
    });
    expect(readDockMemory(JSON.stringify({ panels: { minigames: CHAT, chohan: left } })).panels).toEqual({
      minigames: CHAT,
    });
  });

  it('reads back where a panel no arrangement holds was docked, as any other of the room', () => {
    const memory: DockMemory = {
      panels: { characterImport: CHAT, panelLayouts: { ...CHAT, side: 'left' } },
      tools: {},
    };

    expect(readDockMemory(writeDockMemory(memory))).toEqual(memory);
  });

  it('reads a place at an edge holding many, the last that is read', () => {
    const raw = JSON.stringify({ panels: {}, tools: { gmToolbar: { side: 'left', slot: DOCK_PLACE_MOST - 1 } } });

    expect(readDockMemory(raw).tools.gmToolbar).toEqual({ side: 'left', slot: DOCK_PLACE_MOST - 1 });
  });

  it('reads the share of the upper of two written by an older version as the shares of the two', () => {
    const { shares: _shares, ...older } = CHAT;
    const raw = JSON.stringify({ panels: { chatWindow: { ...older, upperShare: 0.25 } }, tools: {} });

    expect(readDockMemory(raw).panels.chatWindow?.shares).toEqual([0.25, 0.75]);
  });

  it.each([
    ['no shares', {}],
    ['shares written as empty text', { shares: '' }],
    ['a share written as empty text', { shares: ['', 1] }],
    ['a share that is no number', { shares: [null, 1] }],
    ['an upper share written as empty text', { upperShare: '' }],
  ])('reads %s as even, keeping the panel', (_case, written) => {
    const { shares: _shares, ...older } = CHAT;
    const raw = JSON.stringify({ panels: { chatWindow: { ...older, ...written } }, tools: {} });

    expect(readDockMemory(raw).panels.chatWindow).toEqual({ ...older, shares: [] });
  });

  it('reads back a panel whose column was put away, and writes nothing of it for one whose column was not', () => {
    const memory: DockMemory = { panels: { chatWindow: { ...CHAT, stowed: true }, peerMenu: CHAT }, tools: {} };

    const written = writeDockMemory(memory);

    expect(readDockMemory(written)).toEqual(memory);
    expect(JSON.parse(written).panels.peerMenu).not.toHaveProperty('stowed');
  });

  it.each([
    ['nothing of it', {}],
    ['it written as false', { stowed: false }],
    ['it written as empty text', { stowed: '' }],
    ['it written as text', { stowed: 'true' }],
    ['it written as a number', { stowed: 1 }],
  ])('reads a column as not put away of %s, keeping the panel', (_case, written) => {
    const raw = JSON.stringify({ panels: { chatWindow: { ...CHAT, ...written } }, tools: {} });

    expect(readDockMemory(raw).panels.chatWindow).toEqual(CHAT);
  });

  it('reads back a tool folded to its head, and writes nothing of it for one that is not', () => {
    const memory: DockMemory = { panels: {}, tools: { compass: { ...BAR, folded: true }, gmToolbar: BAR } };

    const written = writeDockMemory(memory);

    expect(readDockMemory(written)).toEqual(memory);
    expect(JSON.parse(written).tools.gmToolbar).not.toHaveProperty('folded');
  });

  it.each([
    ['nothing of it', {}],
    ['it written as false', { folded: false }],
    ['it written as empty text', { folded: '' }],
    ['it written as text', { folded: 'true' }],
    ['it written as a number', { folded: 1 }],
  ])('reads a tool as unfolded of %s, keeping where it was docked', (_case, written) => {
    const raw = JSON.stringify({ panels: {}, tools: { compass: { ...BAR, ...written } } });

    expect(readDockMemory(raw).tools.compass).toEqual(BAR);
  });
});

describe('rememberDocks', () => {
  const memory: DockMemory = { panels: { chatWindow: CHAT }, tools: { gmToolbar: BAR } };

  it('remembers where each docked one stands now', () => {
    const moved = { ...CHAT, side: 'left' } as const;

    const next = rememberDocks(memory, {
      panels: [
        ['chatWindow', moved],
        ['peerMenu', CHAT],
      ],
      tools: [['miniPlayer', { side: 'bottom', slot: 0 }]],
    });

    expect(next).toEqual({
      panels: { chatWindow: moved, peerMenu: CHAT },
      tools: { gmToolbar: BAR, miniPlayer: { side: 'bottom', slot: 0 } },
    });
  });

  it('remembers a tool folded to its head as it is seen, and unfolded once it is seen so', () => {
    const folded = rememberDocks(memory, { panels: [], tools: [['gmToolbar', { ...BAR, folded: true }]] });

    expect(folded.tools.gmToolbar).toEqual({ ...BAR, folded: true });
    expect(rememberDocks(folded, { panels: [], tools: [['gmToolbar', BAR]] }).tools.gmToolbar).toEqual(BAR);
  });

  it('remembers a kind seen several times where one of them is docked, whatever order they are seen in', () => {
    const moved = { ...CHAT, side: 'left' } as const;

    for (const panels of [
      [
        ['chatWindow', moved],
        ['chatWindow', null],
      ],
      [
        ['chatWindow', null],
        ['chatWindow', moved],
      ],
    ] as const) {
      expect(rememberDocks(memory, { panels, tools: [] }).panels.chatWindow).toEqual(moved);
    }
  });

  it('forgets each one seen floating', () => {
    const next = rememberDocks(memory, { panels: [['chatWindow', null]], tools: [['gmToolbar', null]] });

    expect(next).toEqual(NO_DOCK_MEMORY);
  });

  it('keeps what it remembers of those not seen, as a panel closed while docked', () => {
    expect(rememberDocks(memory, { panels: [], tools: [] })).toBe(memory);
  });

  it('keeps the place of each not standing among the others, however few of them stand and in whatever order', () => {
    const left = (slot: number) => ({ side: 'left', slot }) as const;
    const four: DockMemory = { panels: {}, tools: { a: left(0), b: left(1), c: left(2), d: left(3) } };

    expect(rememberDocks(four, { panels: [], tools: [['d', left(0)]] })).toBe(four);
    expect(
      rememberDocks(four, {
        panels: [],
        tools: [
          ['b', left(0)],
          ['d', left(1)],
        ],
      })
    ).toBe(four);
    expect(
      rememberDocks(four, {
        panels: [],
        tools: [
          ['d', left(0)],
          ['b', left(1)],
        ],
      }).tools
    ).toEqual({
      a: left(0),
      d: left(1),
      c: left(2),
      b: left(3),
    });
  });

  it('answers the memory given where nothing in it changes', () => {
    const seen = { panels: [['chatWindow', { ...CHAT }]], tools: [['gmToolbar', { ...BAR }]] } as const;

    expect(rememberDocks(memory, seen)).toBe(memory);
  });
});

describe('orderAtSide', () => {
  it('lays those standing at the places remembered among them, in the order they stand, and the rest where they were', () => {
    expect(orderAtSide(['tool:a', 'tool:b', 'tool:c', 'tool:d'], ['tool:d', 'tool:b'])).toEqual([
      'tool:a',
      'tool:d',
      'tool:c',
      'tool:b',
    ]);
  });

  it('lays one docked afresh just after the one standing above it, or just before the topmost standing', () => {
    expect(orderAtSide(['tool:a', 'tool:b', 'tool:c'], ['tool:x', 'tool:b', 'tool:y'])).toEqual([
      'tool:a',
      'tool:x',
      'tool:b',
      'tool:y',
      'tool:c',
    ]);
    expect(orderAtSide([], ['tool:x', 'tool:y'])).toEqual(['tool:x', 'tool:y']);
  });
});

describe('dockPlaceAmong', () => {
  const memory: DockMemory = {
    panels: { chatWindow: { ...CHAT, side: 'left', slot: 3 } },
    tools: { a: { side: 'left', slot: 0 }, b: { side: 'left', slot: 1 }, c: { side: 'right', slot: 2 } },
  };

  it('docks one just before the first of those docked at its side remembered further down than it', () => {
    expect(dockPlaceAmong(memory, 'left', 1, ['tool:a', 'panel:chatWindow'])).toBe(1);
    expect(dockPlaceAmong(memory, 'left', 0, ['panel:chatWindow'])).toBe(0);
  });

  it('docks one after all those docked there where none is remembered further down, passing over those not remembered there', () => {
    expect(dockPlaceAmong(memory, 'left', 4, ['tool:a', 'panel:chatWindow'])).toBe(2);
    expect(dockPlaceAmong(memory, 'left', 1, ['tool:x', 'tool:c', 'tool:a'])).toBe(3);
  });
});
