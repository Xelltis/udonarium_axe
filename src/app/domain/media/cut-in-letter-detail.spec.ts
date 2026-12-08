import {
  isLetterDetailDefault,
  LETTER_DETAIL_BOUNDS,
  LETTER_DETAIL_DEFAULTS,
  LETTER_DETAIL_KEYS,
  readLetterDetail,
  writeLetterDetail,
} from '@axe/domain/media/cut-in-letter-detail';

describe('the finer settings of a layer’s letters', () => {
  it('has fourteen settings, each with a default', () => {
    expect(LETTER_DETAIL_KEYS).toHaveLength(14);
    expect(LETTER_DETAIL_DEFAULTS).toMatchObject({
      order: 'forward',
      exit: 'none',
      fromY: -3,
      fromScale: 3,
      fromRotate: -90,
      fromOpacity: 0,
      fromBlur: 6,
      curve: 'outBack',
    });
  });

  describe('readLetterDetail()', () => {
    it('reads every default from a field that is missing, empty, unreadable or no object', () => {
      for (const stored of [undefined, null, '', '{', 'null', '[1,2]', '"center"', '12', 42, { order: 'center' }]) {
        expect(readLetterDetail(stored), String(stored)).toEqual(LETTER_DETAIL_DEFAULTS);
      }
    });

    it('reads what was set, and the default for whatever was not', () => {
      expect(readLetterDetail('{"order":"center","tilt":-12.5,"exit":"back","curve":"inCubic"}')).toEqual({
        ...LETTER_DETAIL_DEFAULTS,
        order: 'center',
        tilt: -12.5,
        exit: 'back',
        curve: 'inCubic',
      });
    });

    it('reads a number written as text, an empty one among them, as the default rather than as 0', () => {
      expect(readLetterDetail('{"fromY":"","fromScale":"0","fromRotate":"45"}')).toEqual(LETTER_DETAIL_DEFAULTS);
    });

    it('reads a value out of its bounds, or a name it does not know, as the default', () => {
      expect(
        readLetterDetail(
          JSON.stringify({
            order: 'sideways',
            dir: 'north',
            dist: 5,
            tilt: 46,
            tiltMode: 'random',
            exit: 'explode',
            exitMs: 20,
            fromX: 21,
            fromY: -20.5,
            fromScale: -1,
            fromRotate: 1081,
            fromOpacity: 101,
            fromBlur: 41,
            curve: 'bounce',
          })
        )
      ).toEqual(LETTER_DETAIL_DEFAULTS);
    });

    it('reads 0 for a distance and a time to go off as the motion’s own, and the edges of every bound as set', () => {
      const edges = { dist: 2000, tilt: -45, exitMs: 3000, fromX: 20, fromY: -20, fromScale: 10, fromBlur: 40 };

      expect(readLetterDetail('{"dist":0,"exitMs":0}')).toMatchObject({ dist: 0, exitMs: 0 });
      expect(readLetterDetail(JSON.stringify(edges))).toMatchObject(edges);
      expect(readLetterDetail('{"dist":10,"exitMs":50,"fromRotate":-1080}')).toMatchObject({
        dist: 10,
        exitMs: 50,
        fromRotate: -1080,
      });
    });
  });

  describe('the bounds shown and kept to', () => {
    it('are the bounds a number is read and written within, each default inside its own', () => {
      for (const [key, { min, max, orZero }] of Object.entries(LETTER_DETAIL_BOUNDS)) {
        const setting = key as keyof typeof LETTER_DETAIL_BOUNDS;
        const inside = (value: number) => readLetterDetail(JSON.stringify({ [setting]: value }))[setting];

        expect(inside(min), key).toBe(min);
        expect(inside(max), key).toBe(max);
        expect(inside(max + 1), key).toBe(LETTER_DETAIL_DEFAULTS[setting]);
        expect(writeLetterDetail('', { [setting]: max + 1000 }), key).toBe(JSON.stringify({ [setting]: max }));
        const fallback = LETTER_DETAIL_DEFAULTS[setting];
        expect((orZero && fallback === 0) || (fallback >= min && fallback <= max), key).toBe(true);
      }
    });
  });

  describe('isLetterDetailDefault()', () => {
    it('tells settings all at their defaults from any one set', () => {
      expect(isLetterDetailDefault(readLetterDetail(''))).toBe(true);
      expect(isLetterDetailDefault(readLetterDetail('{"later":1}'))).toBe(true);
      expect(isLetterDetailDefault(readLetterDetail('{"tilt":3}'))).toBe(false);
      expect(isLetterDetailDefault(readLetterDetail('{"curve":"linear"}'))).toBe(false);
    });
  });

  describe('writeLetterDetail()', () => {
    it('writes nothing at all where every setting is its default', () => {
      expect(writeLetterDetail('', {})).toBe('');
      expect(writeLetterDetail('', LETTER_DETAIL_DEFAULTS)).toBe('');
      expect(writeLetterDetail('{"tilt":10}', { tilt: 0 })).toBe('');
    });

    it('writes only the settings that differ from their defaults', () => {
      expect(JSON.parse(writeLetterDetail('', { order: 'center', fromY: -3, fromBlur: 0 }))).toEqual({
        order: 'center',
        fromBlur: 0,
      });
    });

    it('keeps a key it does not know, and a value it does not know, when it writes the others', () => {
      const stored = '{"order":"spiral","glyphSet":"runes","tilt":5}';

      expect(JSON.parse(writeLetterDetail(stored, { tilt: 9 }))).toEqual({
        order: 'spiral',
        glyphSet: 'runes',
        tilt: 9,
      });
      expect(JSON.parse(writeLetterDetail(stored, LETTER_DETAIL_DEFAULTS))).toEqual({ glyphSet: 'runes' });
    });

    it('holds a number to its bounds, and leaves a setting alone for a value it cannot take', () => {
      expect(JSON.parse(writeLetterDetail('', { tilt: 90, dist: 5, exitMs: -3, fromBlur: 100 }))).toEqual({
        tilt: 45,
        dist: 10,
        fromBlur: 40,
      });
      const kept = writeLetterDetail('{"order":"reverse"}', {
        order: 'sideways' as never,
        fromX: Number.NaN,
        fromY: '' as never,
      });
      expect(JSON.parse(kept)).toEqual({ order: 'reverse' });
    });

    it('keeps a key that would reach a prototype as an ordinary key', () => {
      const written = writeLetterDetail('{"__proto__":{"polluted":true},"tilt":3}', { tilt: 4 });

      expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
      expect(JSON.parse(written)).toMatchObject({ tilt: 4 });
    });

    it('reads back what it wrote', () => {
      const changes = { order: 'reverse', dir: 'left', dist: 300, tilt: 20, exit: 'rise', fromX: 4 } as const;

      expect(readLetterDetail(writeLetterDetail('', changes))).toEqual({ ...LETTER_DETAIL_DEFAULTS, ...changes });
    });
  });
});
