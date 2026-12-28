import { DEFAULT_PALETTE_LOOK, parsePaletteLook } from '@axe/domain/chat/palette-look';

describe('parsePaletteLook()', () => {
  it('reads back what was kept', () => {
    const look = { layout: 'dense', wraps: { named: false, dense: true }, sendMark: false, wrapsTabs: false } as const;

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
});
