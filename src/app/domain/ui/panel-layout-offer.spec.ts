import { writeChatOffer } from '@axe/domain/chat/chat-offer';
import { DOCK_PLACE_MOST } from '@axe/domain/ui/panel-dock';
import { isPanelLayoutPanel, PanelLayout, PanelLayoutFrame } from '@axe/domain/ui/panel-layout';
import {
  MAX_OFFERED_FRAMES,
  MAX_OFFERED_PANELS,
  offeredPanelLayout,
  panelLayoutOfferOf,
  readPanelLayoutOffer,
  relocateLayoutFrame,
} from '@axe/domain/ui/panel-layout-offer';
import { ROOM_PANELS } from '@axe/domain/ui/room-panel';

describe('an arrangement of the panels handed round the chat', () => {
  const frame = (box: Partial<PanelLayoutFrame> = {}): PanelLayoutFrame => ({
    left: 100,
    top: 50,
    width: 400,
    height: 300,
    folded: false,
    panels: ['chatWindow'],
    front: 0,
    ...box,
  });

  const layout: PanelLayout = { id: 'mine', name: '戦闘用', frames: [frame(), frame({ panels: ['inventory'] })] };

  it('reads back what was handed round, as JSON carries it', () => {
    const carried = JSON.parse(JSON.stringify(panelLayoutOfferOf(layout, { width: 1600, height: 900 })));

    expect(readPanelLayoutOffer(carried)).toEqual({
      name: '戦闘用',
      view: { width: 1600, height: 900 },
      frames: layout.frames,
      unread: 0,
    });
  });

  it('is nothing where it holds no list of frames', () => {
    expect(readPanelLayoutOffer(null)).toBeNull();
    expect(readPanelLayoutOffer({ name: 'A', frames: {} })).toBeNull();
  });

  it('counts the panels it does not read: ones this version has not, and those in a frame that cannot be read', () => {
    const offer = readPanelLayoutOffer({
      frames: [
        { ...frame(), panels: ['chatWindow', 'aPanelFromLater'] },
        { ...frame(), width: 'wide', panels: ['inventory', 'jukebox'] },
        { ...frame(), panels: ['onlyFromLater'] },
      ],
    })!;

    expect(offer.frames.map((held) => held.panels)).toEqual([['chatWindow']]);
    expect(offer.unread).toBe(4);
  });

  it('brings no more frames and panels than an arrangement may, so a line cannot open a window for each of thousands', () => {
    const wide = Array.from({ length: MAX_OFFERED_FRAMES }, () =>
      frame({ panels: ['chatWindow', 'chatWindow', 'chatWindow'] })
    );
    const many = Array.from({ length: MAX_OFFERED_FRAMES + 10 }, () => frame({ panels: ['chatWindow'] }));

    const panelsRead = readPanelLayoutOffer({ frames: wide })!;
    const framesRead = readPanelLayoutOffer({ frames: many })!;

    expect(panelsRead.frames.flatMap((held) => held.panels)).toHaveLength(MAX_OFFERED_PANELS);
    expect(panelsRead.unread).toBe(MAX_OFFERED_FRAMES * 3 - MAX_OFFERED_PANELS);
    expect(framesRead.frames).toHaveLength(MAX_OFFERED_FRAMES);
    expect(framesRead.unread).toBe(10);
  });

  it('reads a window that cannot be read as none, and a name past the longest as cut short', () => {
    const offer = readPanelLayoutOffer({ name: 'x'.repeat(100), view: { width: -1, height: 900 }, frames: [] })!;

    expect(offer.view).toBeNull();
    expect(offer.name.length).toBeLessThan(100);
  });

  describe('carrying a frame over to the reader window', () => {
    it('keeps a frame against the right edge against it in a narrower window', () => {
      const atEdge = frame({ left: 1200, width: 400 });

      expect(relocateLayoutFrame(atEdge, { width: 1600, height: 900 }, { width: 1000, height: 900 })).toMatchObject({
        left: 600,
        width: 400,
      });
    });

    it('puts a frame as far across a wider window as it stood across the first', () => {
      const middle = frame({ left: 600, width: 400 });

      expect(relocateLayoutFrame(middle, { width: 1600, height: 900 }, { width: 2200, height: 900 }).left).toBe(900);
    });

    it('never stands a frame outside the window, however large it was kept', () => {
      const huge = frame({ left: 3000, top: -400, width: 5000, height: 4000 });

      const box = relocateLayoutFrame(huge, null, { width: 800, height: 600 });

      expect(box).toMatchObject({ left: 0, top: 0, width: 800, height: 600 });
    });

    it('keeps whatever else a frame carries, as a later version may add', () => {
      const carrying = { ...frame(), snapped: 'left' } as PanelLayoutFrame;

      expect(relocateLayoutFrame(carrying, null, { width: 1600, height: 900 })).toMatchObject({ snapped: 'left' });
    });

    it('carries a frame docked over with its box before it was docked, and its column as much of the width as it took', () => {
      const docked = frame({
        left: 1240,
        top: 0,
        width: 360,
        height: 900,
        dock: {
          side: 'right',
          slot: 0,
          before: { left: 1200, top: 450, width: 400, height: 300 },
          columnWidth: 360,
          shares: [0.25, 0.75],
          upperShare: 0.25,
        },
      });

      const moved = relocateLayoutFrame(docked, { width: 1600, height: 900 }, { width: 1000, height: 600 });

      expect(moved.dock).toEqual({
        side: 'right',
        slot: 0,
        before: { left: 600, top: 225, width: 400, height: 300 },
        columnWidth: 225,
        shares: [0.25, 0.75],
        upperShare: 0.25,
      });
      expect(relocateLayoutFrame(docked, null, { width: 1000, height: 600 }).dock?.columnWidth).toBe(360);
    });

    it('carries a band docked at the top or the bottom as much of the height as it took', () => {
      const band = frame({
        left: 0,
        top: 660,
        width: 1600,
        height: 240,
        dock: {
          side: 'bottom',
          slot: 0,
          before: { left: 600, top: 300, width: 400, height: 300 },
          columnWidth: 240,
          shares: [],
          upperShare: 0.5,
        },
      });

      const moved = relocateLayoutFrame(band, { width: 1600, height: 900 }, { width: 1000, height: 600 });

      expect(moved.dock?.columnWidth).toBe(160);
    });

    it('makes an arrangement to bring back under the id given', () => {
      const offer = readPanelLayoutOffer(panelLayoutOfferOf(layout, { width: 1600, height: 900 }))!;

      const brought = offeredPanelLayout(offer, { width: 1600, height: 900 }, 'from-the-chat');

      expect(brought).toEqual({ id: 'from-the-chat', name: '戦闘用', frames: layout.frames });
    });
  });

  describe('with frames docked at a side', () => {
    const dock = {
      side: 'left' as const,
      slot: 0,
      before: { left: 400, top: 120, width: 360, height: 420 },
      columnWidth: 360,
      shares: [0.25, 0.5, 0.25],
      upperShare: 1 / 3,
    };

    it('reads where a frame was docked as a kept one is read, and a docking that cannot be read as none', () => {
      const offer = readPanelLayoutOffer({
        view: { width: 1600, height: 900 },
        frames: [
          frame({ dock }),
          { ...frame(), dock: { ...dock, side: 'middle' } },
          { ...frame(), dock: { ...dock, slot: DOCK_PLACE_MOST } },
          frame({ dock: { ...dock, slot: 7 } }),
        ],
      })!;

      expect(offer.frames.map((held) => held.dock)).toEqual([dock, undefined, undefined, { ...dock, slot: 7 }]);
    });

    it('reads, to a version that knows nothing of docking, as frames floating at the boxes they stood in docked', () => {
      const carried = JSON.parse(
        JSON.stringify(
          panelLayoutOfferOf({ id: 'a', name: 'A', frames: [frame({ dock })] }, { width: 1600, height: 900 })
        )
      ) as { frames: Record<string, unknown>[] };
      const { dock: _known, ...earlierKeys } = carried.frames[0];

      expect(readPanelLayoutOffer({ ...carried, frames: [earlierKeys] })?.frames).toEqual([frame()]);
    });

    it('is short enough for a line with as many frames and panels as it may bring, all docked at one edge', () => {
      const longest = ROOM_PANELS.filter(isPanelLayoutPanel).reduce((a, b) => (b.length > a.length ? b : a));
      const frames = Array.from({ length: MAX_OFFERED_FRAMES }, (_, at) =>
        frame({
          left: 12345.678,
          top: 12345.678,
          width: 12345.678,
          height: 12345.678,
          panels: Array.from({ length: MAX_OFFERED_PANELS / MAX_OFFERED_FRAMES }, () => longest),
          front: -1,
          folded: true,
          dock: {
            ...dock,
            slot: at,
            before: { left: 12345.678, top: 12345.678, width: 12345.678, height: 12345.678 },
            columnWidth: 12345.678,
            shares: Array.from({ length: MAX_OFFERED_FRAMES }, () => 0.0123456789012345),
            upperShare: 0.123456789012345,
          },
        })
      );
      const offer = panelLayoutOfferOf(
        { id: 'a', name: 'x'.repeat(30), frames },
        { width: 12345.678, height: 12345.678 }
      );

      expect(writeChatOffer('panelLayout', offer)).not.toBeNull();
      expect(readPanelLayoutOffer(JSON.parse(writeChatOffer('panelLayout', offer)!).body)?.frames).toHaveLength(
        MAX_OFFERED_FRAMES
      );
    });
  });
});
