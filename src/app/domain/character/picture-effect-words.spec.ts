import { readFileSync } from 'node:fs';

import { PICTURE_EFFECT_PRESETS } from '@axe/domain/character/picture-effect';
import {
  PICTURE_EFFECT_NONE_WORDS,
  PICTURE_EFFECT_PRESET_WORDS,
  pictureEffectAskedBy,
  readPictureEffectCode,
} from '@axe/domain/character/picture-effect-words';

interface PictureEffectNames {
  readonly clear: string;
  readonly preset: Record<string, string>;
  readonly panel: { readonly none: string };
}

function namesIn(language: string): PictureEffectNames {
  const tree = JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf-8')) as {
    feature: { character: { pictureEffect: PictureEffectNames } };
  };
  return tree.feature.character.pictureEffect;
}

const LANGUAGES = ['ja', 'en', 'ko'];

describe('the words the effects on a picture are asked for by', () => {
  it('name each state as the menus name it in every language the screen speaks, and no state besides', () => {
    expect(Object.keys(PICTURE_EFFECT_PRESET_WORDS)).toEqual(PICTURE_EFFECT_PRESETS.map((preset) => preset.id));
    for (const preset of PICTURE_EFFECT_PRESETS) {
      expect(PICTURE_EFFECT_PRESET_WORDS[preset.id], preset.id).toEqual(
        LANGUAGES.map((language) => namesIn(language).preset[preset.id])
      );
    }
  });

  it('take every effect off by the names the panel and the menu give having none, in every language', () => {
    expect(PICTURE_EFFECT_NONE_WORDS).toEqual(
      LANGUAGES.flatMap((language) => [namesIn(language).panel.none, namesIn(language).clear])
    );
  });
});

describe('pictureEffectAskedBy()', () => {
  it('lays a state named in any language the screen speaks, or by its id, in either width and either case', () => {
    for (const words of ['毒', 'Poison', 'POISON', '독', 'poison', 'ｐｏｉｓｏｎ', ' 毒 ']) {
      expect(pictureEffectAskedBy(words), words).toEqual({
        kind: 'lay',
        preset: 'poison',
        code: 'blink:flash/green',
        unread: [],
        repeated: [],
      });
    }
    expect(pictureEffectAskedBy('正体不明')).toMatchObject({ kind: 'lay', code: 'color:silhouette/black' });
  });

  it('takes every effect off for a word of having none', () => {
    for (const words of ['なし', '外す', 'none', 'NONE', 'Remove', '없음', '해제']) {
      expect(pictureEffectAskedBy(words), words).toEqual({ kind: 'clear' });
    }
  });

  it('lays the effects a code names, each family once, in the order of the families', () => {
    expect(pictureEffectAskedBy('motion:sway COLOR:MONO')).toEqual({
      kind: 'lay',
      preset: null,
      code: 'color:mono motion:sway',
      unread: [],
      repeated: [],
    });
    expect(pictureEffectAskedBy('ｃｏｌｏｒ：ｔｉｎｔ／ｒｅｄ')).toMatchObject({ kind: 'lay', code: 'color:tint/red' });
  });

  it('tells the words of a code it passes over: those naming nothing, and a second of a family', () => {
    expect(pictureEffectAskedBy('blink:blink poison blink:flash/red glow:pink aura:spin')).toEqual({
      kind: 'lay',
      preset: null,
      code: 'glow:pink blink:blink',
      unread: ['poison', 'aura:spin'],
      repeated: ['blink:flash/red'],
    });
  });

  it('asks for nothing with words that name no state, no having none and no effect', () => {
    for (const words of ['猛毒', '毒 麻痺', 'aura:spin', 'color:rainbow', '']) {
      expect(pictureEffectAskedBy(words), words).toEqual({ kind: 'unknown' });
    }
  });
});

describe('readPictureEffectCode()', () => {
  it('reads a code as the picture reads it, and keeps a later word of a family from taking the place of the first', () => {
    expect(readPictureEffectCode('blink:flash/red blink:blink motion:hop')).toEqual({
      code: 'motion:hop blink:flash/red',
      unread: [],
      repeated: ['blink:blink'],
    });
  });

  it('reads nothing of an empty code', () => {
    expect(readPictureEffectCode('  ')).toEqual({ code: '', unread: [], repeated: [] });
  });
});
