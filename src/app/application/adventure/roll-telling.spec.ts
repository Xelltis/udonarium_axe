import { TestBed } from '@angular/core/testing';
import { rolledForWhat, type RollNames, shownRollOf } from '@axe/application/adventure/roll-telling';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { RollSeen } from '@axe/domain/adventure/rolls-seen';
import { rulesNames } from '@axe/testing/rules5e-fights';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('what dice are shown for', () => {
  const roll: RollSeen = {
    who: 'hero',
    to: 'attack',
    name: 'Longsword',
    at: 'foe',
    dice: [{ sides: 20, face: 14 }],
    plus: 5,
    total: 19,
    against: 13,
    came: 'hit',
  };
  let words: RulesWords;
  let names: RollNames;
  const read = (message: string): string => decodeI18nMessage(message, TestBed.inject(TRANSLATE_FN));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS, ...provideTranslocoTesting()] });
    words = new RulesWords(TestBed.inject(TRANSLATE_FN), rulesNames()).said();
    names = { pieceOf: (id) => (id === 'foe' ? '' : `piece of ${id}`), isFoe: (id) => id === 'foe', words };
  });

  it('is told in the words of the rules, each kind of roll its own', () => {
    const said = (over: Partial<RollSeen>): string => read(rolledForWhat({ ...roll, ...over }, words));
    expect(said({})).toBe('長剣');
    expect(said({ to: 'save', name: 'snare-darts', ability: 'dex' })).toMatch(/：敏捷力セーヴ$/);
    expect(said({ to: 'save', name: '', ability: 'con' })).toBe('耐久力セーヴ');
    expect(said({ to: 'harm' })).toBe('長剣のダメージ');
    expect(said({ to: 'harm', name: '' })).toBe('ダメージ');
    expect(said({ to: 'heal', name: '' })).toBe('回復');
    expect(said({ to: 'death', name: '' })).toBe('死亡セーヴ');
    expect(said({ to: 'initiative', name: '' })).toBe('イニシアチブ');
    expect(said({ to: 'disarm', name: 'snare-darts' })).toMatch(/^「.+」を外す$/);
    expect(said({ to: 'hide', name: '' })).toBe('隠れる');
  });

  it('carries the pieces there are to tell of, and what it had to come to', () => {
    expect(shownRollOf(roll, names)).toEqual({
      who: 'piece of hero',
      at: '',
      isFoe: false,
      dice: roll.dice,
      plus: 5,
      total: 19,
      against: 13,
      isArmour: true,
      end: 'hit',
      of: '',
    });
    expect(shownRollOf({ ...roll, who: 'foe', at: undefined, to: 'save', came: 'made' }, names)).toMatchObject({
      who: '',
      at: '',
      isFoe: true,
      isArmour: false,
      end: 'made',
    });
  });

  it('tells what so much of is dealt or given, by the kinds there are', () => {
    const sum: RollSeen = { ...roll, to: 'harm', against: undefined, came: undefined, types: ['slashing', 'fire'] };
    const { of, end, against } = shownRollOf(sum, names);
    expect([read(of), end, against]).toEqual(['斬撃、火ダメージ', 'harm', undefined]);
    expect(read(shownRollOf({ ...sum, to: 'heal' }, names).of)).toBe('回復');
    expect(shownRollOf({ ...sum, to: 'shield' }, names).end).toBe('shield');
  });
});
