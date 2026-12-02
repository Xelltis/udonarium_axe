import { ContextMenuAction, ContextMenuType } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PICTURE_EFFECT_PRESETS, type PictureEffectPresetId } from '@axe/domain/character/picture-effect';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import {
  buildPictureEffectMenu,
  type PictureEffectChanger,
} from '@axe/features/character/game-character/picture-effect-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');
const STATES = [
  '毒',
  '出血',
  '燃焼',
  '麻痺',
  '睡眠',
  '石化',
  '混乱',
  '魅了',
  '恐怖',
  '暗闇',
  '沈黙',
  '鈍足',
  '瀕死',
  '透明化',
  '興奮',
  '浮遊',
  '正体不明',
  '祝福',
];

/** A changer that writes a state's code on the pieces it may change, as the service does. */
function changer(mayChange: (piece: GameCharacter) => boolean = () => true) {
  return {
    mayChange: vi.fn(mayChange),
    applyPreset: vi.fn((piece: GameCharacter, preset: PictureEffectPresetId) => {
      piece.pictureEffects = PICTURE_EFFECT_PRESETS.find((one) => one.id === preset)!.code;
    }),
    clear: vi.fn((piece: GameCharacter) => (piece.pictureEffects = '')),
  } satisfies PictureEffectChanger;
}

function piece(name: string, pictureEffects = ''): GameCharacter {
  const made = GameCharacter.create(name, 1, '');
  made.pictureEffects = pictureEffects;
  return made;
}

/** The entries gathered under the menu's one entry. */
function entriesOf(menu: ContextMenuAction[]): ContextMenuAction[] {
  expect(menu.map((entry) => entry.name)).toEqual(['画像効果']);
  return menu[0].subActions ?? [];
}

const named = (entries: ContextMenuAction[], name: string) => entries.find((entry) => entry.name === name)!;
const names = (entries: ContextMenuAction[]) =>
  entries.map((entry) => (entry.type === ContextMenuType.SEPARATOR ? '---' : entry.name));

describe('buildPictureEffectMenu', () => {
  afterEach(() => {
    for (const one of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) one.destroy();
    ObjectStore.instance.clearDeleteHistory();
    vi.restoreAllMocks();
  });

  it('offers the eighteen states by name, then taking the effects off', () => {
    const entries = entriesOf(buildPictureEffectMenu([piece('見張り')], changer(), t));

    expect(names(entries)).toEqual([...STATES, '---', '外す']);
  });

  it('offers nothing where none of the pieces may be changed, as to a guest or for a part', () => {
    expect(
      buildPictureEffectMenu(
        [piece('見張り'), piece('頭')],
        changer(() => false),
        t
      )
    ).toEqual([]);
    expect(buildPictureEffectMenu([], changer(), t)).toEqual([]);
  });

  it('lays a state on every piece that may be changed, and on no other', () => {
    const [mine, part, theirs] = [piece('見張り'), piece('頭'), piece('番兵', 'color:mono')];
    const handlers = changer((one) => one !== part);
    const entries = entriesOf(buildPictureEffectMenu([mine, part, theirs], handlers, t));

    named(entries, '燃焼').action!();

    expect(handlers.applyPreset.mock.calls.map(([one, preset]) => [one.name, preset])).toEqual([
      ['見張り', 'burning'],
      ['番兵', 'burning'],
    ]);
    expect([mine, part, theirs].map((one) => one.pictureEffects)).toEqual([
      'color:tint/orange glow:orange motion:tremble',
      '',
      'color:tint/orange glow:orange motion:tremble',
    ]);
  });

  it('ticks the state every piece shows, and none where they show different ones', () => {
    const alike = entriesOf(
      buildPictureEffectMenu(
        [piece('甲', 'color:dark motion:sway'), piece('乙', 'motion:sway color:dark')],
        changer(),
        t
      )
    );
    const apart = entriesOf(
      buildPictureEffectMenu([piece('甲', 'color:dark motion:sway'), piece('乙', 'color:dark')], changer(), t)
    );

    expect(alike.filter((entry) => entry.name.startsWith('✔ ')).map((entry) => entry.name)).toEqual(['✔ 睡眠']);
    expect(apart.some((entry) => entry.name.startsWith('✔ '))).toBe(false);
  });

  it('takes the effects off every piece, to be picked only while one of them carries any', () => {
    const bare = entriesOf(buildPictureEffectMenu([piece('甲'), piece('乙')], changer(), t));
    const pieces = [piece('甲'), piece('乙', 'aura:spin')];
    const handlers = changer();
    const carrying = entriesOf(buildPictureEffectMenu(pieces, handlers, t));

    expect(named(bare, '外す').enabled).toBe(false);
    expect(named(carrying, '外す').enabled).toBe(true);
    named(carrying, '外す').action!();
    expect(handlers.clear).toHaveBeenCalledTimes(2);
    expect(pieces.map((one) => one.pictureEffects)).toEqual(['', '']);
  });

  it('offers choosing the effects one by one before taking them off, where a way to is given', () => {
    const onChooseInDetail = vi.fn();
    const entries = entriesOf(buildPictureEffectMenu([piece('見張り')], changer(), t, onChooseInDetail));

    expect(names(entries).slice(-3)).toEqual(['---', '詳しく選ぶ…', '外す']);
    named(entries, '詳しく選ぶ…').action!();
    expect(onChooseInDetail).toHaveBeenCalledOnce();
  });

  it('names no piece, so one whose name is kept back is not told by it', () => {
    const hidden = piece('秘密の刺客', 'blink:flash/red');
    hidden.hideName = true;
    const entries = entriesOf(buildPictureEffectMenu([hidden], changer(), t));

    expect(entries.some((entry) => entry.name.includes('秘密の刺客'))).toBe(false);
  });

  it('makes no sound as it lays a state on and takes it off', () => {
    const play = vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    const entries = entriesOf(buildPictureEffectMenu([piece('見張り', 'glow:yellow')], changer(), t));

    named(entries, '毒').action!();
    named(entries, '外す').action!();

    expect(play).not.toHaveBeenCalled();
  });
});
