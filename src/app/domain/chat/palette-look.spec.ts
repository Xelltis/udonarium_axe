import {
  DEFAULT_PALETTE_LOOK,
  paletteFontSize,
  type PaletteLook,
  parsePaletteLook,
} from '@axe/domain/chat/palette-look';

describe('parsePaletteLook()', () => {
  it('reads back what was kept', () => {
    const look: PaletteLook = {
      layout: 'dense',
      wraps: { named: false, dense: true },
      sendMark: false,
      wrapsTabs: false,
      fontSize: 12,
      pieceWidth: 'medium',
      tabWidth: 'small',
      ownBox: true,
    };

    expect(parsePaletteLook(JSON.stringify(look))).toEqual(look);
  });

  it('is as for a reader who set nothing, wherever nothing readable was kept', () => {
    for (const raw of [null, '', '{', 'null', '3', '[]', '{"layout":"wide","wraps":3,"sendMark":"no"}']) {
      expect(parsePaletteLook(raw), String(raw)).toEqual(DEFAULT_PALETTE_LOOK);
    }
    expect(parsePaletteLook('{"wraps":{"dense":true}}')).toEqual({
      ...DEFAULT_PALETTE_LOOK,
      wraps: { named: true, dense: true },
    });
  });

  it('reads a look kept before words and widths could be set as one that leaves them as they were', () => {
    const before = '{"layout":"dense","wraps":{"named":true,"dense":false},"sendMark":true,"wrapsTabs":null}';

    expect(parsePaletteLook(before)).toEqual({ ...DEFAULT_PALETTE_LOOK, layout: 'dense' });
  });

  it('takes no size out of bounds and no width it does not know', () => {
    const kept = parsePaletteLook('{"fontSize":99,"pieceWidth":"huge","tabWidth":3}');

    expect(kept).toEqual({ ...DEFAULT_PALETTE_LOOK, fontSize: 24 });
    expect([paletteFontSize(3), paletteFontSize(12.4), paletteFontSize(Number.NaN)]).toEqual([10, 12, 13]);
  });
});
