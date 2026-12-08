import {
  pictureEffectAt,
  pictureEffectPeriodMs,
  type PictureEffectSample,
  type PictureRgb,
  readPictureEffects,
  shadePicture,
} from '@axe/domain/character/picture-effect';
import {
  colourMatrices,
  glowFilter,
  glowRing,
  pictureTracks,
  pictureTransform,
  rgbCss,
  stillPicture,
} from '@axe/ui/components/effect-picture/effect-picture-look';

/** What an SVG colour matrix's values do to a colour wholly opaque, each channel held between 0 and 1 afterwards. */
function throughMatrix(values: string, rgb: PictureRgb): PictureRgb {
  const m = values.split(' ').map(Number);
  const row = (at: number) =>
    Math.min(1, Math.max(0, m[at] * rgb[0] + m[at + 1] * rgb[1] + m[at + 2] * rgb[2] + m[at + 3] + m[at + 4]));
  return [row(0), row(5), row(10)];
}

describe('the look of a picture drawn with effects on the page', () => {
  describe('stillPicture()', () => {
    it('holds each effect at its still look', () => {
      expect(stillPicture(readPictureEffects('blink:blink')).opacity).toBeCloseTo(0.65);
      expect(stillPicture(readPictureEffects('motion:float')).dy).toBeCloseTo(0.06);
      expect(stillPicture(readPictureEffects('blink:flash/red')).mix).toBeCloseTo(0.4);
      expect(stillPicture(readPictureEffects('motion:tremble'))).toMatchObject({ dx: 0, dy: 0, turn: 0, scale: 1 });
    });
  });

  describe('rgbCss()', () => {
    it('writes a colour in whole steps, with its opacity where it is not solid', () => {
      expect(rgbCss([1, 0.5, 0])).toBe('rgb(255 128 0)');
      expect(rgbCss([0, 0, 0], 0.25)).toBe('rgb(0 0 0 / 0.25)');
    });
  });

  describe('pictureTransform()', () => {
    it('writes nothing for a picture that does not move', () => {
      expect(pictureTransform(stillPicture(readPictureEffects('color:mono glow:yellow')))).toBe('');
    });

    it('moves it by parts of its own size, up being minus, then turns and grows it', () => {
      expect(pictureTransform(stillPicture(readPictureEffects('motion:float')))).toBe(
        'translate(0%, -6%) rotate(0deg) scale(1)'
      );
      expect(pictureTransform(stillPicture(readPictureEffects('motion:wobble')))).toMatch(
        /^translate\(0%, 1\.4286%\) rotate\(-6deg\) scale\(1\)$/
      );
    });
  });

  describe('glowFilter()', () => {
    const glowing = stillPicture(readPictureEffects('glow:yellow'));

    it('draws the glow out to its part of the shorter side, in its colour', () => {
      expect(glowFilter(glowing, 200)).toBe(
        'drop-shadow(0 0 6px rgb(249 168 37)) drop-shadow(0 0 12px rgb(249 168 37))'
      );
    });

    it('draws none where the edge does not glow, or the size is not known yet', () => {
      expect(glowFilter(stillPicture(readPictureEffects('color:mono')), 200)).toBe('');
      expect(glowFilter(glowing, 0)).toBe('');
    });

    it('draws an edge glowing in and out at the strength it holds still', () => {
      expect(glowFilter(stillPicture(readPictureEffects('blink:shine')), 100)).toBe(
        'drop-shadow(0 0 3px rgb(255 255 255 / 0.8)) drop-shadow(0 0 6px rgb(255 255 255 / 0.8))'
      );
    });
  });

  describe('glowRing()', () => {
    it('draws the glow as a ring inside the frame, its width a part of the frame', () => {
      expect(glowRing(stillPicture(readPictureEffects('glow:pink')))).toBe('inset 0 0 6cqmin 1.5cqmin rgb(173 20 87)');
      expect(glowRing(stillPicture(readPictureEffects('color:mono')))).toBe('');
    });
  });

  describe('colourMatrices()', () => {
    const colours: PictureRgb[] = [
      [0, 0, 0],
      [1, 1, 1],
      [0.9, 0.2, 0.1],
      [0.1, 0.6, 0.85],
      [0.5, 0.5, 0.5],
    ];
    const codes = [
      '',
      'color:mono',
      'color:sepia',
      'color:dark',
      'color:invert',
      'color:tint/green',
      'color:silhouette/#336699',
      'blink:flash/red',
      'color:sepia blink:flash/blue',
      'color:tint/purple blink:flash/yellow',
    ];

    it('changes every colour as shadePicture says, each matrix held between 0 and 1', () => {
      for (const code of codes) {
        const sample: PictureEffectSample = stillPicture(readPictureEffects(code));
        const [change, mix] = colourMatrices(sample);
        for (const rgb of colours) {
          const drawn = throughMatrix(mix, throughMatrix(change, rgb));
          const said = shadePicture(sample, rgb);
          drawn.forEach((channel, at) => expect(channel, `${code} on ${rgb.join(',')}`).toBeCloseTo(said[at], 3));
        }
      }
    });

    it('leaves the opacity as it is', () => {
      for (const values of colourMatrices(stillPicture(readPictureEffects('color:invert blink:flash/red')))) {
        expect(values.split(' ').slice(15)).toEqual(['0', '0', '0', '1', '0']);
      }
    });
  });

  describe('pictureTracks()', () => {
    it('makes none for effects that hold still', () => {
      expect(pictureTracks(readPictureEffects('color:tint/green glow:yellow fade:ghost'), 200)).toEqual([]);
    });

    it('makes one for each effect that moves, over one of its rounds', () => {
      const tracks = pictureTracks(readPictureEffects('color:mono motion:sway blink:blink'), 200);

      expect(tracks.map((track) => [track.part, track.periodMs])).toEqual([
        ['figure', pictureEffectPeriodMs('sway')],
        ['figure', pictureEffectPeriodMs('blink')],
      ]);
      expect(Object.keys(tracks[0].frames[0])).toEqual(['transform']);
      expect(Object.keys(tracks[1].frames[0])).toEqual(['opacity']);
    });

    it('takes every keyframe from what the effects do at its moment, as often as a screen draws', () => {
      const effects = readPictureEffects('motion:tremble');
      const [track] = pictureTracks(effects, 200);
      const steps = track.frames.length - 1;

      expect(steps).toBeGreaterThanOrEqual(60);
      track.frames.forEach((frame, step) => {
        const sample = pictureEffectAt(effects, (track.periodMs * step) / steps);
        expect(frame['transform']).toBe(pictureTransform(sample) || 'translate(0%, 0%) rotate(0deg) scale(1)');
      });
    });

    it('ends each round where it began, so that it goes round without a jump', () => {
      for (const code of [
        'motion:hop',
        'motion:pulse',
        'motion:wobble',
        'blink:blink',
        'blink:flash/red',
        'blink:shine',
      ]) {
        const [track] = pictureTracks(readPictureEffects(code), 200);
        expect(track.frames.at(-1), code).toEqual(track.frames[0]);
      }
    });

    it('blinks no fainter than the floor, faded as well', () => {
      const [track] = pictureTracks(readPictureEffects('fade:ghost blink:blink'), 200);

      expect(Math.min(...track.frames.map((frame) => Number(frame['opacity'])))).toBeCloseTo(0.2);
    });

    it('flashes the colour laid over the picture, in the flash’s colour even while none of it shows', () => {
      const [track] = pictureTracks(readPictureEffects('blink:flash/red'), 200);

      expect(track.part).toBe('tint');
      expect(track.frames[0]).toEqual({ opacity: 0, backgroundColor: 'rgb(198 40 40)' });
      expect(Math.max(...track.frames.map((frame) => Number(frame['opacity'])))).toBeCloseTo(0.65, 2);
    });

    it('glows the edge in and out once the size is known, under the filter the picture wears', () => {
      const effects = readPictureEffects('blink:shine');

      expect(pictureTracks(effects, 0)).toEqual([]);
      const [track] = pictureTracks(effects, 100, 'url(#look)');
      expect(track.part).toBe('figure');
      expect(String(track.frames[0]['filter'])).toMatch(
        /^url\(#look\) drop-shadow\(0 0 3px rgb\(255 255 255 \/ 0\.3\)\)/
      );
    });
  });
});
