import { PanelLayout, PanelLayoutFrame } from '@axe/domain/ui/panel-layout';
import {
  MAX_OFFERED_FRAMES,
  MAX_OFFERED_PANELS,
  offeredPanelLayout,
  panelLayoutOfferOf,
  readPanelLayoutOffer,
  relocateLayoutFrame,
} from '@axe/domain/ui/panel-layout-offer';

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
      const carrying = { ...frame(), dock: 'left' } as PanelLayoutFrame;

      expect(relocateLayoutFrame(carrying, null, { width: 1600, height: 900 })).toMatchObject({ dock: 'left' });
    });

    it('makes an arrangement to bring back under the id given', () => {
      const offer = readPanelLayoutOffer(panelLayoutOfferOf(layout, { width: 1600, height: 900 }))!;

      const brought = offeredPanelLayout(offer, { width: 1600, height: 900 }, 'from-the-chat');

      expect(brought).toEqual({ id: 'from-the-chat', name: '戦闘用', frames: layout.frames });
    });
  });
});
