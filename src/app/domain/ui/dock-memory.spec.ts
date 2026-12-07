import {
  type DockMemory,
  NO_DOCK_MEMORY,
  readDockMemory,
  rememberDocks,
  writeDockMemory,
} from '@axe/domain/ui/dock-memory';
import { MAX_LAYOUT_TOOL_NAME } from '@axe/domain/ui/panel-layout';

const CHAT = { side: 'right', slot: 0, columnWidth: 600, upperShare: 0.5 } as const;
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
    ['a place past what a column holds', { panels: { chatWindow: { ...CHAT, slot: 2 } } }],
    ['a place past what a band holds', { tools: { gmToolbar: { side: 'top', slot: 1 } } }],
    ['a place before the first', { tools: { gmToolbar: { side: 'left', slot: -1 } } }],
    ['a place between two', { tools: { gmToolbar: { side: 'left', slot: 0.5 } } }],
    ['a place written as empty text', { tools: { gmToolbar: { side: 'left', slot: '' } } }],
    ['a column of no width', { panels: { chatWindow: { ...CHAT, columnWidth: 0 } } }],
    ['a column whose width is empty text', { panels: { chatWindow: { ...CHAT, columnWidth: '' } } }],
    ['a share that is no number', { panels: { chatWindow: { ...CHAT, upperShare: null } } }],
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

  it('reads a share past the whole as the whole', () => {
    const raw = JSON.stringify({ panels: { chatWindow: { ...CHAT, upperShare: 3 } }, tools: {} });

    expect(readDockMemory(raw).panels.chatWindow?.upperShare).toBe(1);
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
