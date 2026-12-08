import {
  PICTURE_EFFECT_COLOURS,
  PICTURE_EFFECT_FAMILIES,
  PICTURE_EFFECT_KINDS,
  pictureEffectFamilyOf,
  readPictureEffects,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import {
  PICTURE_EFFECT_KINDS_BY_FAMILY,
  pictureEffectLabels,
  pictureEffectRows,
  withColourChosen,
  withKindChosen,
} from '@axe/features/character/picture-effect-panel/picture-effect-choices';

describe('the effects on a picture as they are offered', () => {
  it('offers every kind once, under its own family, the families in the order they are laid on', () => {
    expect(Object.keys(PICTURE_EFFECT_KINDS_BY_FAMILY)).toEqual([...PICTURE_EFFECT_FAMILIES]);
    expect(Object.values(PICTURE_EFFECT_KINDS_BY_FAMILY).flat().sort()).toEqual([...PICTURE_EFFECT_KINDS].sort());
    for (const [family, kinds] of Object.entries(PICTURE_EFFECT_KINDS_BY_FAMILY)) {
      expect(kinds.every((kind) => pictureEffectFamilyOf(kind) === family)).toBe(true);
    }
  });

  it('shows each family with the effect chosen of it, and none for a family the picture has none of', () => {
    const rows = pictureEffectRows('color:tint/blue motion:sway');

    expect(rows.map((row) => [row.family, row.chosen?.kind ?? null])).toEqual([
      ['color', 'tint'],
      ['glow', null],
      ['fade', null],
      ['motion', 'sway'],
      ['blink', null],
    ]);
  });

  it('marks in a family none is chosen of the kind a state shows there, with the state’s name, and nothing in a family chosen', () => {
    const fromStates = [
      { effect: readPictureEffects('color:dark')[0], from: '睡眠' },
      { effect: readPictureEffects('motion:sway')[0], from: '睡眠' },
      { effect: readPictureEffects('blink:flash/green')[0], from: '毒' },
    ];

    expect(pictureEffectRows('color:tint/blue', fromStates).map((row) => [row.family, row.fromState])).toEqual([
      ['color', null],
      ['glow', null],
      ['fade', null],
      ['motion', { kind: 'sway', name: '睡眠' }],
      ['blink', { kind: 'flash', name: '毒' }],
    ]);
    expect(pictureEffectRows('color:tint/blue').every((row) => row.fromState === null)).toBe(true);
  });

  it('offers the named colours, the one chosen ticked, to an effect that takes a colour, and none to one that takes none', () => {
    const [color, , , motion] = pictureEffectRows('color:tint/blue motion:sway');

    expect(color.colours.map((colour) => colour.word)).toEqual([...PICTURE_EFFECT_COLOURS]);
    expect(color.colours.filter((colour) => colour.chosen).map((colour) => colour.word)).toEqual(['blue']);
    expect(color.ownColourChosen).toBe(false);
    expect(color.ownColour).toBe('#1565c0');
    expect(motion.colours).toEqual([]);
    expect(motion.ownColourChosen).toBe(false);
  });

  it('tells a colour of the reader’s own from the named ones, and starts the reader’s own from it', () => {
    const [, glow] = pictureEffectRows('glow:#12ab34');

    expect(glow.colours.some((colour) => colour.chosen)).toBe(false);
    expect(glow.ownColourChosen).toBe(true);
    expect(glow.ownColour).toBe('#12ab34');
  });

  it('draws each named colour as the effect would be drawn in it', () => {
    const [, , , , blink] = pictureEffectRows('blink:flash/red');
    const css = Object.fromEntries(blink.colours.map((colour) => [colour.word, colour.css]));

    expect(css['white']).toBe('rgb(255 255 255)');
    expect(css['black']).toBe('rgb(0 0 0)');
    expect(css['red']).toBe('rgb(198 40 40)');
  });
});

describe('choosing the effects on a picture', () => {
  it('puts a kind in place of the one of its family, in its own colour, beside those of the others', () => {
    expect(withKindChosen('color:tint/blue motion:sway', 'color', 'silhouette')).toBe(
      'color:silhouette/black motion:sway'
    );
    expect(withKindChosen('color:tint/blue', 'blink', 'flash')).toBe('color:tint/blue blink:flash/red');
  });

  it('keeps the colour of a kind chosen again', () => {
    expect(withKindChosen('glow:pink', 'glow', 'glow')).toBe('glow:pink');
  });

  it('takes a family off for no kind, and leaves the code as it was for a kind of another family', () => {
    expect(withKindChosen('color:mono motion:sway', 'motion', null)).toBe('color:mono');
    expect(withKindChosen('color:mono', 'motion', 'tint')).toBe('color:mono');
  });

  it('draws an effect in another colour, by name or as written, and leaves one that takes none, or is not there, as it was', () => {
    expect(withColourChosen('color:tint/green motion:hop', 'tint', 'purple')).toBe('color:tint/purple motion:hop');
    expect(withColourChosen('blink:shine', 'shine', '#ABCDEF')).toBe('blink:shine/#abcdef');
    expect(withColourChosen('motion:hop', 'hop', 'red')).toBe('motion:hop');
    expect(withColourChosen('motion:hop', 'tint', 'red')).toBe('motion:hop');
    expect(withColourChosen('color:tint/green', 'tint', '  ')).toBe('color:tint/green');
  });

  it('writes only what the effects read back as they were written, whatever is chosen', () => {
    let code = '';
    for (const family of PICTURE_EFFECT_FAMILIES) {
      for (const kind of PICTURE_EFFECT_KINDS_BY_FAMILY[family]) {
        code = withKindChosen(code, family, kind);
        for (const colour of [...PICTURE_EFFECT_COLOURS, '#102030']) code = withColourChosen(code, kind, colour);
        expect(writePictureEffects(readPictureEffects(code))).toBe(code);
      }
    }
  });
});

describe('the effects on a picture as the reader is told them', () => {
  it('names each kind with its colour, telling a named colour from one written as a hex', () => {
    expect(pictureEffectLabels('color:mono glow:#00ff00 blink:flash/red')).toEqual([
      { kind: 'mono', colour: '', named: false, css: '' },
      { kind: 'glow', colour: '#00ff00', named: false, css: 'rgb(0 255 0)' },
      { kind: 'flash', colour: 'red', named: true, css: 'rgb(198 40 40)' },
    ]);
  });

  it('tells nothing for no effect, or for what this version cannot read', () => {
    expect(pictureEffectLabels('')).toEqual([]);
    expect(pictureEffectLabels('aura:spin')).toEqual([]);
    expect(pictureEffectLabels(undefined)).toEqual([]);
  });
});
