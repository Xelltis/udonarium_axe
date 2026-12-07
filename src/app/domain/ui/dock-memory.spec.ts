import {
  type DockMemory,
  NO_DOCK_MEMORY,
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
});

describe('rememberDocks', () => {
  const memory: DockMemory = { panels: { chatWindow: CHAT }, tools: { gmToolbar: BAR } };

  it('remembers where each docked one stands now', () => {
    const moved = { ...CHAT, side: 'left' } as const;

    const next = rememberDocks(memory, {
      panels: [
        ['chatWindow', moved],
        ['peerMenu', { ...CHAT, slot: 1 }],
      ],
      tools: [['miniPlayer', { side: 'bottom', slot: 0 }]],
    });

    expect(next).toEqual({
      panels: { chatWindow: moved, peerMenu: { ...CHAT, slot: 1 } },
      tools: { gmToolbar: BAR, miniPlayer: { side: 'bottom', slot: 0 } },
    });
  });

  it('forgets each one seen floating', () => {
    const next = rememberDocks(memory, { panels: [['chatWindow', null]], tools: [['gmToolbar', null]] });

    expect(next).toEqual(NO_DOCK_MEMORY);
  });

  it('keeps what it remembers of those not seen, as a panel closed while docked', () => {
    expect(rememberDocks(memory, { panels: [], tools: [] })).toBe(memory);
  });

  it('answers the memory given where nothing in it changes', () => {
    const seen = { panels: [['chatWindow', { ...CHAT }]], tools: [['gmToolbar', { ...BAR }]] } as const;

    expect(rememberDocks(memory, seen)).toBe(memory);
  });
});
