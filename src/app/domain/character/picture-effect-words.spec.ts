import { readFileSync } from 'node:fs';

import {
  PICTURE_EFFECT_FAMILIES,
  PICTURE_EFFECT_KINDS,
  PICTURE_EFFECT_PRESETS,
  readPictureEffects,
} from '@axe/domain/character/picture-effect';
import {
  PICTURE_EFFECT_FAMILY_WORDS,
  PICTURE_EFFECT_FIXED_WORDS,
  PICTURE_EFFECT_KIND_WORDS,
  PICTURE_EFFECT_NONE_WORDS,
  PICTURE_EFFECT_PRESET_WORDS,
  pictureEffectAskedBy,
  pictureEffectNamesIn,
  pictureEffectsChangedBy,
  readPictureEffectCode,
  type RoomStateLook,
} from '@axe/domain/character/picture-effect-words';

interface PictureEffectNames {
  readonly clear: string;
  readonly preset: Record<string, string>;
  readonly kind: Record<string, string>;
  readonly family: Record<string, string>;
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

  it('name each kind as the panel names it in every language, and no kind besides', () => {
    expect(Object.keys(PICTURE_EFFECT_KIND_WORDS).sort()).toEqual([...PICTURE_EFFECT_KINDS].sort());
    for (const kind of PICTURE_EFFECT_KINDS) {
      expect(PICTURE_EFFECT_KIND_WORDS[kind], kind).toEqual(LANGUAGES.map((language) => namesIn(language).kind[kind]));
    }
  });

  it('name each family as the panel heads it in every language, and no family besides', () => {
    expect(Object.keys(PICTURE_EFFECT_FAMILY_WORDS)).toEqual([...PICTURE_EFFECT_FAMILIES]);
    for (const family of PICTURE_EFFECT_FAMILIES) {
      expect(PICTURE_EFFECT_FAMILY_WORDS[family], family).toEqual(
        LANGUAGES.map((language) => namesIn(language).family[family])
      );
    }
  });

  it('take every effect off by the names the panel and the menu give having none, in every language', () => {
    expect(PICTURE_EFFECT_NONE_WORDS).toEqual(
      LANGUAGES.flatMap((language) => [namesIn(language).panel.none, namesIn(language).clear])
    );
  });

  it('spell no two things alike, so that the order they are read in never decides between them', () => {
    const meaningOf = new Map<string, string>();
    for (const { word, meaning } of PICTURE_EFFECT_FIXED_WORDS) {
      const said = JSON.stringify(meaning);
      expect(meaningOf.get(word) ?? said, word).toBe(said);
      meaningOf.set(word, said);
    }
    expect(meaningOf.size).toBeGreaterThan(100);
  });
});

describe('pictureEffectAskedBy()', () => {
  const none: readonly RoomStateLook[] = [];

  it('lays a state named in any language the screen speaks, or by its id, in either width and either case', () => {
    for (const words of ['毒', 'Poison', 'POISON', '독', 'poison', 'ｐｏｉｓｏｎ', ' 毒 ']) {
      expect(pictureEffectAskedBy(words, none), words).toEqual({
        kind: 'change',
        change: { kind: 'lay', code: 'blink:flash/green' },
        unread: [],
        repeated: [],
        sharedName: null,
      });
    }
    expect(pictureEffectAskedBy('正体不明', none)).toMatchObject({
      change: { kind: 'lay', code: 'color:silhouette/black' },
    });
  });

  it('takes every effect off for a word of having none', () => {
    for (const words of ['なし', '外す', 'none', 'NONE', 'Remove', '없음', '해제']) {
      expect(pictureEffectAskedBy(words, none), words).toMatchObject({ kind: 'change', change: { kind: 'clear' } });
    }
  });

  it('changes the family of a kind named in any language, or by its id, and that family alone', () => {
    for (const words of ['震える', 'Tremble', '떨림', 'tremble', 'ＴＲＥＭＢＬＥ']) {
      expect(pictureEffectAskedBy(words, none), words).toMatchObject({
        kind: 'change',
        change: { kind: 'pick', effect: 'tremble' },
      });
    }
    expect(pictureEffectAskedBy('black  and WHITE', none)).toMatchObject({ change: { kind: 'pick', effect: 'mono' } });
    expect(pictureEffectAskedBy('빛나는 테두리', none)).toMatchObject({ change: { kind: 'pick', effect: 'glow' } });
  });

  it('takes the effect of one family off for its name, a colon and a word of having none', () => {
    for (const words of ['動き:なし', 'Motion:None', 'motion:none', '움직임:없음', '動き：外す', ' 動き : なし ']) {
      expect(pictureEffectAskedBy(words, none), words).toMatchObject({
        kind: 'change',
        change: { kind: 'drop', family: 'motion' },
      });
    }
    expect(pictureEffectAskedBy('glow:none', none)).toMatchObject({ change: { kind: 'drop', family: 'glow' } });
    expect(pictureEffectAskedBy('明滅:없음', none)).toMatchObject({ change: { kind: 'drop', family: 'blink' } });
  });

  it('lays the effects a code names, each family once, in the order of the families', () => {
    expect(pictureEffectAskedBy('motion:sway COLOR:MONO', none)).toEqual({
      kind: 'change',
      change: { kind: 'lay', code: 'color:mono motion:sway' },
      unread: [],
      repeated: [],
      sharedName: null,
    });
    expect(pictureEffectAskedBy('ｃｏｌｏｒ：ｔｉｎｔ／ｒｅｄ', none)).toMatchObject({
      change: { kind: 'lay', code: 'color:tint/red' },
    });
  });

  it('tells the words of a code it passes over: those naming nothing, and a second of a family', () => {
    expect(pictureEffectAskedBy('blink:blink poison blink:flash/red glow:pink aura:spin', none)).toEqual({
      kind: 'change',
      change: { kind: 'lay', code: 'glow:pink blink:blink' },
      unread: ['poison', 'aura:spin'],
      repeated: ['blink:flash/red'],
      sharedName: null,
    });
  });

  it('asks for nothing with words that name no state, no kind, no having none and no effect', () => {
    for (const words of ['猛毒', '毒 麻痺', '動き', '動き:震える', 'aura:spin', 'color:rainbow', '']) {
      expect(pictureEffectAskedBy(words, none), words).toEqual({ kind: 'unknown' });
    }
  });

  describe('against the states the room lists', () => {
    const room: readonly RoomStateLook[] = [
      { name: '猛毒', look: 'blink:flash/purple motion:wobble' },
      { name: '呪い', look: '' },
      { name: '未来', look: 'aura:spin' },
      { name: '毒', look: 'color:tint/green' },
      { name: '睡眠', look: 'color:dark motion:sway' },
      { name: '影', look: 'color:silhouette/purple' },
      { name: '麻痺' },
      { name: 'なし', look: 'color:mono' },
    ];

    it('lays the look the room gives a state of its own, in place of every effect, in either width and either case', () => {
      expect(pictureEffectAskedBy('猛毒', room)).toEqual({
        kind: 'change',
        change: { kind: 'lay', code: 'motion:wobble blink:flash/purple' },
        unread: [],
        repeated: [],
        sharedName: null,
      });
      expect(pictureEffectAskedBy('ｃｕｒｓｅｄ', [{ name: 'Cursed', look: 'color:mono' }])).toMatchObject({
        change: { kind: 'lay', code: 'color:mono' },
      });
    });

    it('tells the name of a state that has no look this version draws, which lays nothing', () => {
      expect(pictureEffectAskedBy('呪い', room)).toEqual({ kind: 'lookless' });
      expect(pictureEffectAskedBy('未来', room)).toEqual({ kind: 'lookless' });
    });

    it('lays the room’s look before a state’s or a kind’s of the same name, telling where the two differ', () => {
      expect(pictureEffectAskedBy('毒', room)).toMatchObject({
        change: { kind: 'lay', code: 'color:tint/green' },
        sharedName: 'room',
      });
      expect(pictureEffectAskedBy('影', room)).toMatchObject({
        change: { kind: 'lay', code: 'color:silhouette/purple' },
        sharedName: 'room',
      });
      expect(pictureEffectAskedBy('睡眠', room)).toMatchObject({
        change: { kind: 'lay', code: 'color:dark motion:sway' },
        sharedName: null,
      });
    });

    it('reads a state the room gives no look by the name read in every room', () => {
      expect(pictureEffectAskedBy('麻痺', room)).toMatchObject({
        change: { kind: 'lay', code: 'color:tint/yellow motion:tremble' },
        sharedName: null,
      });
    });

    it('takes every effect off for a word of having none, whatever state of the room it names', () => {
      expect(pictureEffectAskedBy('なし', room)).toMatchObject({ change: { kind: 'clear' }, sharedName: 'fixed' });
      expect(pictureEffectAskedBy('外す', room)).toMatchObject({ change: { kind: 'clear' }, sharedName: null });
    });
  });
});

describe('pictureEffectsChangedBy()', () => {
  it('puts a kind in place of the one of its family, in its own colour, and keeps the other families', () => {
    expect(pictureEffectsChangedBy('color:tint/blue motion:sway', { kind: 'pick', effect: 'tremble' })).toBe(
      'color:tint/blue motion:tremble'
    );
    expect(pictureEffectsChangedBy('motion:sway', { kind: 'pick', effect: 'silhouette' })).toBe(
      'color:silhouette/black motion:sway'
    );
  });

  it('keeps the colour of a kind put on again', () => {
    expect(pictureEffectsChangedBy('glow:pink motion:hop', { kind: 'pick', effect: 'glow' })).toBe(
      'glow:pink motion:hop'
    );
  });

  it('takes the effect of one family off, and leaves a code without one as it was', () => {
    expect(pictureEffectsChangedBy('color:mono motion:sway blink:blink', { kind: 'drop', family: 'motion' })).toBe(
      'color:mono blink:blink'
    );
    expect(pictureEffectsChangedBy('color:mono', { kind: 'drop', family: 'motion' })).toBe('color:mono');
  });

  it('lays a code in place of every effect, and takes every one off', () => {
    expect(pictureEffectsChangedBy('color:mono motion:sway', { kind: 'lay', code: 'blink:flash/green' })).toBe(
      'blink:flash/green'
    );
    expect(pictureEffectsChangedBy('color:mono aura:spin', { kind: 'clear' })).toBe('');
  });

  it('keeps what a later version laid, but where every effect is taken off', () => {
    const later = 'color:mono aura:spin/red';
    expect(pictureEffectsChangedBy(later, { kind: 'pick', effect: 'hop' })).toBe('color:mono motion:hop aura:spin/red');
    expect(pictureEffectsChangedBy(later, { kind: 'drop', family: 'color' })).toBe('aura:spin/red');
    expect(pictureEffectsChangedBy(later, { kind: 'lay', code: 'glow' })).toBe('glow:yellow aura:spin/red');
  });

  it('reads anything but a code as none', () => {
    expect(pictureEffectsChangedBy(undefined, { kind: 'pick', effect: 'sway' })).toBe('motion:sway');
    expect(pictureEffectsChangedBy(3, { kind: 'drop', family: 'color' })).toBe('');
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

  it('reads a family having none as a word of its family that lays nothing, and takes the family', () => {
    expect(readPictureEffectCode('glow:none motion:NONE color:mono')).toEqual({
      code: 'color:mono',
      unread: [],
      repeated: [],
    });
    expect(readPictureEffectCode('motion:none motion:sway')).toEqual({
      code: '',
      unread: [],
      repeated: ['motion:sway'],
    });
  });
});

describe('a family having none', () => {
  it('is no effect of the family wherever a code or a name is read, the edge’s colour never standing for it', () => {
    for (const family of PICTURE_EFFECT_FAMILIES) {
      const word = `${family}:none`;
      expect(readPictureEffects(word), word).toEqual([]);
      expect(readPictureEffectCode(word), word).toEqual({ code: '', unread: [], repeated: [] });
      expect(pictureEffectAskedBy(word, []), word).toMatchObject({ change: { kind: 'drop', family } });
      expect(pictureEffectsChangedBy('glow:pink motion:hop', { kind: 'lay', code: word }), word).toBe('');
    }
  });
});

describe('pictureEffectNamesIn()', () => {
  const room: readonly RoomStateLook[] = [
    { name: '猛毒', look: 'blink:flash/purple' },
    { name: '呪い', look: '' },
  ];

  it('offers in each language names every one of which is read back as a change', () => {
    for (const language of ['ja', 'en', 'ko'] as const) {
      const names = pictureEffectNamesIn(language, room);
      for (const name of names) {
        expect(pictureEffectAskedBy(name, room), `${language} ${name}`).toMatchObject({ kind: 'change' });
      }
      expect(names.length, language).toBe(1 + PICTURE_EFFECT_PRESETS.length + PICTURE_EFFECT_KINDS.length + 5 + 1);
    }
  });

  it('offers the room’s states that have a look first, in the language’s own names, and having none last', () => {
    const names = pictureEffectNamesIn('en', room);

    expect(names.slice(0, 3)).toEqual(['猛毒', 'Poison', 'Bleeding']);
    expect(names).not.toContain('呪い');
    expect(names).toContain('Tremble');
    expect(names).toContain('Motion:None');
    expect(names.at(-1)).toBe('None');
  });
});
