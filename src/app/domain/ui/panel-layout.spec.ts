import { PeerRole } from '@axe/domain/peer/peer-role';
import { DOCK_PLACE_MOST } from '@axe/domain/ui/panel-dock';
import {
  changePanelLayouts,
  defaultPanelLayoutName,
  fitLayoutFrame,
  isPanelLayoutPanel,
  MAX_PANEL_LAYOUT_NAME,
  MAX_PANEL_LAYOUTS,
  mayOpenLayoutPanel,
  PanelLayout,
  PanelLayoutFrame,
  panelLayoutSize,
  planPanelLayout,
  readPanelLayouts,
  trimPanelLayoutName,
  upperShareOf,
  writePanelLayouts,
} from '@axe/domain/ui/panel-layout';
import { StandingRoomPanelName } from '@axe/domain/ui/room-panel';
import { seatOf } from '@axe/testing/menu-seat';

function frameOf(panels: StandingRoomPanelName[], patch: Partial<PanelLayoutFrame> = {}): PanelLayoutFrame {
  return { left: 10, top: 20, width: 300, height: 200, folded: false, panels, front: 0, ...patch };
}

function layoutOf(frames: PanelLayoutFrame[], name = '戦闘用'): PanelLayout {
  return { id: 'layout-1', name, frames };
}

describe('the panels an arrangement may hold', () => {
  it('holds the panels a menu entry opens, and neither the panel the arrangements are kept from nor one no entry opens', () => {
    expect(isPanelLayoutPanel('chatWindow')).toBe(true);
    expect(isPanelLayoutPanel('inventory')).toBe(true);
    expect(isPanelLayoutPanel('aiLink')).toBe(true);
    expect(isPanelLayoutPanel('characterRoster')).toBe(true);
    expect(isPanelLayoutPanel('handOverview')).toBe(true);
    expect(isPanelLayoutPanel('panelLayouts')).toBe(false);
    expect(isPanelLayoutPanel('characterImport')).toBe(false);
    expect(isPanelLayoutPanel('aiGm')).toBe(false);
    expect(isPanelLayoutPanel('minigames')).toBe(true);
    expect(isPanelLayoutPanel('chohan')).toBe(false);
    expect(isPanelLayoutPanel('sheet')).toBe(false);
    expect(isPanelLayoutPanel('')).toBe(false);
  });

  it('lets a seat open the panels its menus offer it alone', () => {
    expect(mayOpenLayoutPanel('chatWindow', seatOf(PeerRole.Player))).toBe(true);
    expect(mayOpenLayoutPanel('objectList', seatOf(PeerRole.GameMaster))).toBe(true);
    expect(mayOpenLayoutPanel('objectList', seatOf(PeerRole.Player))).toBe(false);
    expect(mayOpenLayoutPanel('panelLayouts', seatOf(PeerRole.GameMaster))).toBe(false);
  });
});

describe('an arrangement as a browser keeps it', () => {
  it('reads back what it wrote', () => {
    const layouts = [
      layoutOf([frameOf(['chatWindow', 'inventory'], { front: 1, folded: true }), frameOf(['peerMenu'])]),
      { ...layoutOf([]), id: 'layout-2', name: '空' },
    ];

    expect(readPanelLayouts(writePanelLayouts(layouts))).toEqual(layouts);
  });

  it('reads nothing from nothing, from what is no list and from what cannot be read', () => {
    expect(readPanelLayouts(null)).toEqual([]);
    expect(readPanelLayouts('')).toEqual([]);
    expect(readPanelLayouts('{"id":"a"}')).toEqual([]);
    expect(readPanelLayouts('[oops')).toEqual([]);
  });

  it('leaves out an arrangement with no id or no name, and the later of two under one id', () => {
    const raw = JSON.stringify([
      { id: '', name: 'A', frames: [] },
      { id: 'a', name: '   ', frames: [] },
      { id: 'b', name: 'B', frames: [] },
      { id: 'b', name: 'B again', frames: [] },
      { name: 'no id', frames: [] },
      'text',
      null,
    ]);

    expect(readPanelLayouts(raw)).toEqual([{ id: 'b', name: 'B', frames: [] }]);
  });

  it('leaves out a frame with a number missing, written as text or no size, never reading empty text as nought', () => {
    const good = frameOf(['chatWindow']);
    const raw = JSON.stringify([
      {
        id: 'a',
        name: 'A',
        frames: [
          good,
          { ...good, left: '' },
          { ...good, top: '12' },
          { ...good, width: 0 },
          { ...good, height: -5 },
          { ...good, left: null },
          { left: 1, top: 1, width: 10, panels: ['chatWindow'] },
        ],
      },
    ]);

    expect(readPanelLayouts(raw)[0].frames).toEqual([good]);
  });

  it('leaves out the panels it does not know, and a frame left holding none', () => {
    const raw = JSON.stringify([
      {
        id: 'a',
        name: 'A',
        frames: [
          frameOf(['chatWindow', 'aPanelOfALaterVersion' as never, 'inventory'], { front: 2 }),
          frameOf(['panelLayouts' as never]),
          { ...frameOf([]), panels: 'chatWindow' },
        ],
      },
    ]);

    expect(readPanelLayouts(raw)[0].frames).toEqual([frameOf(['chatWindow', 'inventory'], { front: 1 })]);
  });

  it('reads a panel kept by the name it went by before another took it in as that one, in front where it was', () => {
    const raw = JSON.stringify([
      { id: 'a', name: 'A', frames: [frameOf(['chatWindow', 'chohan' as never], { front: 1 })] },
    ]);

    expect(readPanelLayouts(raw)[0].frames).toEqual([frameOf(['chatWindow', 'minigames'], { front: 1 })]);
  });

  it('reads the front as the first tab where it is out of the row or was a panel left out, and folded as true alone', () => {
    const raw = JSON.stringify([
      {
        id: 'a',
        name: 'A',
        frames: [
          { ...frameOf(['chatWindow', 'inventory']), front: 7, folded: 'true' },
          { ...frameOf(['unknown' as never, 'inventory']), front: 0 },
          { ...frameOf(['chatWindow']), front: undefined, folded: undefined },
        ],
      },
    ]);

    expect(readPanelLayouts(raw)[0].frames.map((frame) => [frame.front, frame.folded])).toEqual([
      [0, false],
      [0, false],
      [0, false],
    ]);
  });

  it('keeps a front that was none of the panels held as none, and reads any other number below nought as the first tab', () => {
    const raw = JSON.stringify([
      {
        id: 'a',
        name: 'A',
        frames: [
          { ...frameOf(['chatWindow', 'inventory']), front: -1 },
          { ...frameOf(['chatWindow', 'inventory']), front: -2 },
        ],
      },
    ]);

    expect(readPanelLayouts(raw)[0].frames.map((frame) => frame.front)).toEqual([-1, 0]);
  });

  it('keeps which of two tabs of one panel was in front, counting the tabs it can read', () => {
    const raw = JSON.stringify([
      {
        id: 'a',
        name: 'A',
        frames: [
          { ...frameOf(['chatWindow', 'chatWindow']), front: 1 },
          { ...frameOf(['unknown' as never, 'chatWindow', 'chatWindow']), front: 2 },
          { ...frameOf(['chatWindow', 'chatWindow']), front: 1.5 },
        ],
      },
    ]);

    expect(readPanelLayouts(raw)[0].frames.map((frame) => frame.front)).toEqual([1, 1, 0]);
    expect(readPanelLayouts(writePanelLayouts(readPanelLayouts(raw)))[0].frames[0].front).toBe(1);
  });

  it('keeps no more arrangements than a browser may', () => {
    const many = Array.from({ length: MAX_PANEL_LAYOUTS + 3 }, (_, at) => ({
      id: `id-${at}`,
      name: `N${at}`,
      frames: [],
    }));

    expect(readPanelLayouts(JSON.stringify(many))).toHaveLength(MAX_PANEL_LAYOUTS);
  });

  it('keeps a name without the spaces around it and no longer than a name may be', () => {
    expect(trimPanelLayoutName('  戦闘用  ')).toBe('戦闘用');
    expect(trimPanelLayoutName('   ')).toBe('');
    expect([...trimPanelLayoutName('あ'.repeat(MAX_PANEL_LAYOUT_NAME + 5))]).toHaveLength(MAX_PANEL_LAYOUT_NAME);
  });

  it('counts the panels over all its frames', () => {
    expect(panelLayoutSize(layoutOf([frameOf(['chatWindow', 'inventory']), frameOf(['peerMenu'])]))).toBe(3);
    expect(panelLayoutSize(layoutOf([]))).toBe(0);
  });
});

describe('fitLayoutFrame', () => {
  const view = { width: 1000, height: 600 };

  it('leaves a frame that stands inside the window as it is', () => {
    expect(fitLayoutFrame({ left: 100, top: 50, width: 400, height: 300 }, view)).toEqual({
      left: 100,
      top: 50,
      width: 400,
      height: 300,
    });
  });

  it('moves a frame kept in a larger window back inside this one', () => {
    expect(fitLayoutFrame({ left: 1500, top: 900, width: 400, height: 300 }, view)).toEqual({
      left: 600,
      top: 300,
      width: 400,
      height: 300,
    });
    expect(fitLayoutFrame({ left: -40, top: -10, width: 400, height: 300 }, view)).toMatchObject({ left: 0, top: 0 });
  });

  it('makes a frame larger than the window no larger than it', () => {
    expect(fitLayoutFrame({ left: 200, top: 100, width: 1600, height: 900 }, view)).toEqual({
      left: 0,
      top: 0,
      width: 1000,
      height: 600,
    });
  });
});

describe('planPanelLayout', () => {
  const standing = (name: StandingRoomPanelName, panel: string, frame: string) => ({ name, panel, frame });

  it('gives each place the panel of its name already standing, and closes the panels it has no place for', () => {
    const plan = planPanelLayout(layoutOf([frameOf(['chatWindow']), frameOf(['inventory'])]), [
      standing('inventory', 'inv', 'f1'),
      standing('jukebox', 'juke', 'f2'),
      standing('chatWindow', 'chat', 'f3'),
    ]);

    expect(plan.frames).toEqual([['chat'], ['inv']]);
    expect(plan.closed).toEqual(['juke']);
  });

  it('leaves a place no panel stands for to be opened', () => {
    const plan = planPanelLayout(layoutOf([frameOf(['chatWindow', 'inventory'])]), [
      standing('inventory', 'inv', 'f1'),
    ]);

    expect(plan.frames).toEqual([[null, 'inv']]);
    expect(plan.closed).toEqual([]);
  });

  it('closes every panel standing for an arrangement that holds none', () => {
    const plan = planPanelLayout(layoutOf([]), [standing('chatWindow', 'chat', 'f1')]);

    expect(plan.frames).toEqual([]);
    expect(plan.closed).toEqual(['chat']);
  });

  it('takes the second of two panels under one name for the second place, and closes a third', () => {
    const plan = planPanelLayout(layoutOf([frameOf(['chatWindow']), frameOf(['chatWindow'])]), [
      standing('chatWindow', 'chat-1', 'f1'),
      standing('chatWindow', 'chat-2', 'f2'),
      standing('chatWindow', 'chat-3', 'f3'),
    ]);

    expect(plan.frames).toEqual([['chat-1'], ['chat-2']]);
    expect(plan.closed).toEqual(['chat-3']);
  });

  it('keeps panels grouped as they were kept in the frame they already share', () => {
    const plan = planPanelLayout(layoutOf([frameOf(['chatWindow']), frameOf(['chatWindow', 'inventory'])]), [
      standing('chatWindow', 'grouped-chat', 'group'),
      standing('inventory', 'grouped-inv', 'group'),
      standing('chatWindow', 'lone-chat', 'lone'),
    ]);

    expect(plan.frames).toEqual([['lone-chat'], ['grouped-chat', 'grouped-inv']]);
    expect(plan.closed).toEqual([]);
  });
});

describe('defaultPanelLayoutName', () => {
  const numbered = (number: number) => `配置${number}`;

  it('is the first numbered name no arrangement has', () => {
    expect(defaultPanelLayoutName([], numbered)).toBe('配置1');
    expect(defaultPanelLayoutName(['配置1', '配置3', '戦闘用'], numbered)).toBe('配置2');
    expect(defaultPanelLayoutName(['配置1', '配置2'], numbered)).toBe('配置3');
  });

  it('ends, with the number written after the name, where the name takes no number', () => {
    const bare = () => 'feature.panelLayout.defaultName';

    expect(defaultPanelLayoutName([], bare)).toBe('feature.panelLayout.defaultName');
    expect(defaultPanelLayoutName(['feature.panelLayout.defaultName'], bare)).toBe('feature.panelLayout.defaultName 2');
    expect(defaultPanelLayoutName(['feature.panelLayout.defaultName', 'feature.panelLayout.defaultName 2'], bare)).toBe(
      'feature.panelLayout.defaultName 3'
    );
  });
});

describe('planPanelLayout with panels that cannot be moved', () => {
  const standing = (name: StandingRoomPanelName, panel: string, frame: string) => ({ name, panel, frame });

  it('hands them only the places the others leave open, however many of a frame they share a frame with', () => {
    const layout = layoutOf([frameOf(['chatWindow', 'tableSetting'])]);
    const movable = [standing('chatWindow', 'chat-2', 'lone-1'), standing('tableSetting', 'setting-2', 'lone-2')];
    const fixed = [standing('chatWindow', 'chat-1', 'filling'), standing('tableSetting', 'setting-1', 'filling')];

    const plan = planPanelLayout(layout, movable, fixed);

    expect(plan.frames).toEqual([['chat-2', 'setting-2']]);
    expect(plan.closed).toEqual(['chat-1', 'setting-1']);
  });

  it('hands them a place none of the others takes', () => {
    const layout = layoutOf([frameOf(['chatWindow']), frameOf(['inventory'])]);

    const plan = planPanelLayout(
      layout,
      [standing('inventory', 'inv', 'f1')],
      [standing('chatWindow', 'chat', 'filling')]
    );

    expect(plan.frames).toEqual([['chat'], ['inv']]);
    expect(plan.closed).toEqual([]);
  });
});

describe('planPanelLayout among frames that fill as many places', () => {
  const standing = (name: StandingRoomPanelName, panel: string, frame: string) => ({ name, panel, frame });
  const where: Record<string, number> = { older: 100, newer: 600 };
  const farFrom = (frame: string, kept: PanelLayoutFrame) => Math.abs(where[frame] - kept.left);

  it('leaves each of two panels of one name in the frame standing where its frame was kept', () => {
    // Kept back to front, the one opened first raised since: the newer one's frame comes first.
    const layout = layoutOf([frameOf(['chatWindow'], { left: 600 }), frameOf(['chatWindow'], { left: 100 })]);
    const panels = [standing('chatWindow', 'chat-1', 'older'), standing('chatWindow', 'chat-2', 'newer')];

    expect(planPanelLayout(layout, panels, [], farFrom).frames).toEqual([['chat-2'], ['chat-1']]);
    expect(planPanelLayout(layout, panels).frames).toEqual([['chat-1'], ['chat-2']]);
  });

  it('still matches the frame that fills more places first, however far it stands', () => {
    const layout = layoutOf([frameOf(['chatWindow', 'inventory'], { left: 100 })]);
    const panels = [
      standing('chatWindow', 'near-chat', 'older'),
      standing('chatWindow', 'far-chat', 'newer'),
      standing('inventory', 'far-inventory', 'newer'),
    ];

    const plan = planPanelLayout(layout, panels, [], farFrom);

    expect(plan.frames).toEqual([['far-chat', 'far-inventory']]);
    expect(plan.closed).toEqual(['near-chat']);
  });
});

describe('changePanelLayouts', () => {
  const kept = { id: 'a', name: 'A', frames: [frameOf(['chatWindow'])] };
  // What a later version wrote: a panel and a field this one does not know.
  const later = {
    id: 'b',
    name: 'B',
    pinned: true,
    frames: [{ ...frameOf(['chatWindow', 'aPanelOfALaterVersion' as never]), front: 1, snapped: 'left' }],
  };
  const written = JSON.stringify([kept, later, 'not an arrangement']);
  const after = (raw: string) => JSON.parse(raw) as unknown[];

  it('writes every other arrangement back exactly as it was written, what this version cannot read among it', () => {
    const renamed = after(changePanelLayouts(written, { kind: 'name', id: 'a', name: 'A2' }));
    expect(renamed).toEqual([{ ...kept, name: 'A2' }, later, 'not an arrangement']);

    const added = after(changePanelLayouts(written, { kind: 'keep', layout: { id: 'c', name: 'C', frames: [] } }));
    expect(added).toEqual([kept, later, 'not an arrangement', { id: 'c', name: 'C', frames: [] }]);

    const forgotten = after(changePanelLayouts(written, { kind: 'forget', id: 'a' }));
    expect(forgotten).toEqual([later, 'not an arrangement']);
  });

  it('gives the arrangement named new frames or a new name, leaving the rest of what was written of it', () => {
    const frames = [frameOf(['inventory'])];

    expect(after(changePanelLayouts(written, { kind: 'frames', id: 'b', frames }))[1]).toEqual({ ...later, frames });
    expect(after(changePanelLayouts(written, { kind: 'name', id: 'b', name: 'B2' }))[1]).toEqual({
      ...later,
      name: 'B2',
    });
  });

  it('keeps no arrangement past as many as a browser may hold, and changes nothing for an id it does not hold', () => {
    const full = JSON.stringify(
      Array.from({ length: MAX_PANEL_LAYOUTS }, (_, at) => ({ id: `id-${at}`, name: `N${at}`, frames: [] }))
    );

    expect(changePanelLayouts(full, { kind: 'keep', layout: { id: 'more', name: 'More', frames: [] } })).toBe(full);
    expect(changePanelLayouts(written, { kind: 'forget', id: 'nobody' })).toBe(written);
  });

  it('begins afresh from nothing and from what is no list', () => {
    const layout = { id: 'c', name: 'C', frames: [] };

    expect(after(changePanelLayouts(null, { kind: 'keep', layout }))).toEqual([layout]);
    expect(after(changePanelLayouts('[oops', { kind: 'keep', layout }))).toEqual([layout]);
    expect(after(changePanelLayouts('{"id":"a"}', { kind: 'forget', id: 'a' }))).toEqual([]);
  });
});

describe('a frame of an arrangement kept docked at a side', () => {
  const before = { left: 400, top: 120, width: 360, height: 420 };
  const dock = { side: 'left' as const, slot: 1, before, columnWidth: 360, shares: [0.2, 0.6, 0.2], upperShare: 0.25 };
  const docked = frameOf(['chatWindow'], { left: 0, top: 400, width: 360, height: 400, dock });
  const read = (frame: unknown) =>
    readPanelLayouts(JSON.stringify([{ id: 'a', name: 'A', frames: [frame] }]))[0]?.frames[0];

  it('reads back where it was docked, the box it floated at before and how its column was drawn', () => {
    expect(read(JSON.parse(JSON.stringify(docked)))).toEqual(docked);
  });

  it('writes a frame that floated with nothing of docking, exactly as before panels could be docked', () => {
    expect(writePanelLayouts([layoutOf([frameOf(['chatWindow'])])])).toBe(
      '[{"id":"layout-1","name":"戦闘用","frames":[{"left":10,"top":20,"width":300,"height":200,"folded":false,"panels":["chatWindow"],"front":0}]}]'
    );
    expect(read(frameOf(['chatWindow']))).not.toHaveProperty('dock');
  });

  it('reads a frame whose docking cannot be read as one that floated, at the box it stood in', () => {
    const floating = frameOf(['chatWindow'], { left: 0, top: 400, width: 360, height: 400 });
    const unreadable = [
      { ...dock, side: 'middle' },
      { ...dock, slot: DOCK_PLACE_MOST },
      { ...dock, slot: -1 },
      { ...dock, slot: 0.5 },
      { ...dock, before: { ...before, width: 0 } },
      { ...dock, before: { ...before, left: '400' } },
      { ...dock, before: null },
      { ...dock, columnWidth: 0 },
      { ...dock, columnWidth: Number.POSITIVE_INFINITY },
      'left',
      null,
    ];

    for (const bad of unreadable) expect(read({ ...floating, dock: bad })).toEqual(floating);
  });

  it('reads back a frame docked in a band at the top or the bottom, at any place along it', () => {
    const band = { ...dock, side: 'bottom' as const, slot: 0, columnWidth: 240 };
    const floating = frameOf(['chatWindow'], { left: 0, top: 400, width: 360, height: 400 });

    expect(read({ ...floating, dock: band })?.dock).toEqual(band);
    expect(read({ ...floating, dock: { ...band, side: 'top' } })?.dock?.side).toBe('top');
    expect(read({ ...floating, dock: { ...band, slot: 3 } })?.dock?.slot).toBe(3);
  });

  it('reads the share of the upper of two written by a version that kept only that as the shares of the two', () => {
    const { shares: _shares, ...older } = dock;

    expect(read({ ...docked, dock: { ...older, upperShare: 0.25 } })?.dock).toEqual({
      ...older,
      shares: [0.25, 0.75],
      upperShare: 0.25,
    });
  });

  it.each([
    ['no shares and no upper share', {}],
    ['an upper share written as empty text', { upperShare: '' }],
    ['an upper share written as text', { upperShare: '0.5' }],
    ['an upper share that is no number', { upperShare: null }],
    ['shares written as empty text', { shares: '' }],
    ['a share that is no number', { shares: [0.5, null] }],
  ])('reads %s as even, keeping the frame docked', (_case, written) => {
    const { shares: _shares, upperShare: _upper, ...older } = dock;

    expect(read({ ...docked, dock: { ...older, ...written } })?.dock).toEqual({
      ...older,
      shares: [],
      upperShare: 0.5,
    });
  });

  it('reads back a frame whose column was put away, and writes nothing of it for one whose column was not', () => {
    const stowed = { ...docked, dock: { ...dock, stowed: true as const } };
    const written = JSON.parse(writePanelLayouts([layoutOf([stowed, docked])])) as {
      frames: { dock: Record<string, unknown> }[];
    }[];

    expect(read(written[0].frames[0])).toEqual(stowed);
    expect(written[0].frames[1].dock).not.toHaveProperty('stowed');
  });

  it.each([
    ['it written as false', { stowed: false }],
    ['it written as empty text', { stowed: '' }],
    ['it written as text', { stowed: 'true' }],
    ['it written as a number', { stowed: 1 }],
  ])('reads a column as not put away of %s, keeping the frame docked', (_case, written) => {
    expect(read({ ...docked, dock: { ...dock, ...written } })).toEqual(docked);
  });

  it('writes the share of the upper of the first two beside the shares, for a version that knew of two at the most', () => {
    expect(upperShareOf([0.2, 0.6, 0.2])).toBe(0.25);
    expect(upperShareOf([1])).toBe(0.5);
    expect(upperShareOf([])).toBe(0.5);
  });

  it('reads, to a version that knows nothing of docking, as a frame floating at the box it stood in docked', () => {
    const written = JSON.parse(writePanelLayouts([layoutOf([docked])])) as { frames: Record<string, unknown>[] }[];
    const { dock: _known, ...earlierKeys } = written[0].frames[0];

    expect(Object.keys(earlierKeys)).toEqual(['left', 'top', 'width', 'height', 'folded', 'panels', 'front']);
    expect(read(earlierKeys)).toEqual(frameOf(['chatWindow'], { left: 0, top: 400, width: 360, height: 400 }));
  });

  it('keeps its docking where an earlier version changes another arrangement or renames this one, and loses it where one keeps this one over', () => {
    const raw = writePanelLayouts([
      { id: 'a', name: 'A', frames: [docked] },
      { id: 'b', name: 'B', frames: [frameOf(['inventory'])] },
    ]);
    const after = (change: Parameters<typeof changePanelLayouts>[1]) =>
      readPanelLayouts(changePanelLayouts(raw, change)).find((layout) => layout.id === 'a')?.frames[0];

    expect(after({ kind: 'frames', id: 'b', frames: [frameOf(['jukebox'])] })).toEqual(docked);
    expect(after({ kind: 'forget', id: 'b' })).toEqual(docked);
    expect(after({ kind: 'name', id: 'a', name: 'A2' })).toEqual(docked);
    expect(after({ kind: 'frames', id: 'a', frames: [frameOf(['chatWindow'])] })).not.toHaveProperty('dock');
  });
});

describe('the tools an arrangement kept docked', () => {
  const tools = [
    { name: 'plToolbar', side: 'top' as const, slot: 0 },
    { name: 'clock', side: 'left' as const, slot: 1 },
  ];
  const withTools: PanelLayout = { ...layoutOf([frameOf(['chatWindow'])]), tools };
  const readTools = (written: unknown) =>
    readPanelLayouts(JSON.stringify([{ id: 'a', name: 'A', frames: [], tools: written }]))[0].tools;

  it('reads back the tools it wrote, each by its name, its side and its place', () => {
    expect(readPanelLayouts(writePanelLayouts([withTools]))).toEqual([withTools]);
    expect(readPanelLayouts(changePanelLayouts(null, { kind: 'keep', layout: withTools }))).toEqual([withTools]);
  });

  it('writes the tools anew with the frames of the arrangement kept over, and nothing of them where none is docked', () => {
    const raw = writePanelLayouts([withTools]);
    const keptOver = (docked?: typeof tools) =>
      readPanelLayouts(changePanelLayouts(raw, { kind: 'frames', id: 'layout-1', frames: [], tools: docked }))[0];

    expect(keptOver([tools[1]]).tools).toEqual([tools[1]]);
    expect(keptOver([])).not.toHaveProperty('tools');
    expect(keptOver()).not.toHaveProperty('tools');
  });

  it('reads an arrangement kept before tools could be docked with no tools, and keeps them as written by another change', () => {
    const earlier = { ...layoutOf([frameOf(['chatWindow'])]), id: 'earlier' };
    const raw = writePanelLayouts([earlier, withTools]);

    expect(readPanelLayouts(raw)[0]).not.toHaveProperty('tools');
    expect(readPanelLayouts(changePanelLayouts(raw, { kind: 'name', id: 'layout-1', name: '探索' }))[1].tools).toEqual(
      tools
    );
  });

  it('leaves out a tool it cannot read, and the later of two under one name', () => {
    expect(
      readTools([
        { name: '', side: 'left', slot: 0 },
        { name: 'x'.repeat(41), side: 'left', slot: 0 },
        { name: 7, side: 'left', slot: 0 },
        { name: 'clock', side: 'middle', slot: 0 },
        { name: 'clock', side: 'left', slot: DOCK_PLACE_MOST },
        { name: 'clock', side: 'left', slot: 0.5 },
        { name: 'clock', side: 'left', slot: '0' },
        'clock',
        null,
        { name: 'clock', side: 'right', slot: 1 },
        { name: 'clock', side: 'left', slot: 0 },
      ])
    ).toEqual([{ name: 'clock', side: 'right', slot: 1 }]);
  });

  it('reads a list of tools that is no list as none written', () => {
    expect(readTools({ name: 'clock', side: 'left', slot: 0 })).toBeUndefined();
    expect(readTools('clock')).toBeUndefined();
    expect(readTools([])).toEqual([]);
  });
});
