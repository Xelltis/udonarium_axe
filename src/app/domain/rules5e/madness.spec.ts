import { answered } from '@axe/domain/rules5e/answering';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { dropEffects, hasCondition } from '@axe/domain/rules5e/conditions';
import { type Curing, isCuredBy } from '@axe/domain/rules5e/curing';
import { grant, hurt, inflict } from '@axe/domain/rules5e/harm';
import { crackedBy, dreadIt, goMad, isMad, maddenedTo } from '@axe/domain/rules5e/madness';
import {
  MADNESS_KINDS,
  MADNESS_TABLES,
  MADNESSES,
  type MadnessId,
  type MadnessKind,
} from '@axe/domain/rules5e/madness-tables';
import { ROUNDS_A_MINUTE, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

/** Somebody with a friend beside it and another some way off, and a foe before it. */
function there(edition: RulesEdition = '5.1'): { battle: Battle; me: Fighter; friend: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy({ hp: 60 }), 5, 5],
      ['friend', dummy({ hp: 60 }), 6, 5],
      ['foe', dummy({ id: 'horror', hp: 60 }), 5, 9],
    ],
    { edition }
  );
  const [me, friend, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
  me.side = friend.side = 'party';
  foe.side = 'foes';
  return { battle, me, friend, foe };
}

/** The face of a hundred a madness of a kind comes of, the highest there is. */
function faceOf(kind: MadnessKind, of: MadnessId): number {
  return MADNESS_TABLES[kind].find(([, id]) => id === of)![0];
}
function madWith(
  at: ReturnType<typeof there>,
  kind: MadnessKind,
  of: MadnessId,
  more: [number, number][] = []
): Beat[] {
  return goMad(at.battle, at.me, kind, { name: 'x', by: 'foe' }, rolls([faceOf(kind, of), 100], [3, 10], ...more));
}
const cures = (battle: Battle, id: string, who: Fighter): boolean => {
  const curing: Curing = { id, conditions: undefined, lifts: undefined, endsOne: undefined };
  return who.effects.some((one) => isCuredBy(battle, curing, one));
};

describe('the tables of madness', () => {
  it('go up to a hundred each, with a madness of its own for every face', () => {
    for (const kind of MADNESS_KINDS) {
      const ends = MADNESS_TABLES[kind].map(([upTo]) => upTo as number);
      expect(ends.at(-1)).toBe(100);
      expect(ends).toEqual([...ends].sort((a, b) => a - b));
    }
    expect(new Set(MADNESSES).size).toBe(40);
  });

  it('last minutes, tens of hours or till cured', () => {
    const of = { short: 'visions', long: 'phantoms', indefinite: 'lying' } as const;
    const lasting = MADNESS_KINDS.map((kind) => {
      const at = there();
      const [told] = madWith(at, kind, of[kind]);
      const [{ until, turns }] = at.me.effects;
      return [(told as { lasts?: number }).lasts, until, turns];
    });

    expect(lasting).toEqual([
      [3, 'spell', 3 * ROUNDS_A_MINUTE],
      [30, 'spell', 30 * ROUNDS_AN_HOUR],
      [undefined, 'cured', undefined],
    ]);
  });

  it('are of the older book alone, and nothing to the dead', () => {
    expect(madWith(there('5.2.1'), 'short', 'visions')).toEqual([]);
    const at = there();
    at.me.dead = true;
    expect(madWith(at, 'short', 'visions')).toEqual([]);
  });

  it('wear off with the time they last', () => {
    const at = there();
    madWith(at, 'short', 'visions');

    wearBetweenFights(at.battle, 3 * ROUNDS_A_MINUTE - 1, rolls());
    expect(isMad(at.me)).toBe(true);
    wearBetweenFights(at.battle, 1, rolls());
    expect(isMad(at.me)).toBe(false);
  });
});

describe('what a madness does', () => {
  it('brings the condition the table says', () => {
    const found = (
      [
        ['short', 'withdrawn', 'paralyzed'],
        ['short', 'raving', 'incapacitated'],
        ['short', 'terror', 'frightened'],
        ['short', 'dazed', 'stunned'],
        ['short', 'swoon', 'unconscious'],
        ['long', 'senseless', 'unconscious'],
      ] as const
    ).map(([kind, of, condition]) => {
      const at = there();
      madWith(at, kind, of);
      return hasCondition(at.me, condition);
    });

    expect(found).toEqual([true, true, true, true, true, true]);
  });

  it('blinds one time in four and deafens the rest', () => {
    const of = (face: number): boolean[] => {
      const at = there();
      madWith(at, 'long', 'senses', [[face, 100]]);
      return [hasCondition(at.me, 'blinded'), hasCondition(at.me, 'deafened')];
    };

    expect([of(25), of(26)]).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('ends for one drawn into itself with any harm, and not for one that lies senseless', () => {
    const [drawn, senseless] = (['withdrawn', 'senseless'] as const).map((of) => {
      const at = there();
      madWith(at, of === 'withdrawn' ? 'short' : 'long', of);
      hurt(at.battle, at.me, [{ type: 'fire', amount: 1 }], { name: 'y' }, rolls());
      return isMad(at.me);
    });

    expect([drawn, senseless]).toEqual([false, true]);
  });

  it('has one go for whoever is nearest till it is over', () => {
    const at = there();
    expect(madWith(at, 'short', 'fury')).toContainEqual({
      is: 'berserk',
      who: 'me',
      on: true,
      name: 'madness-fury',
    });
    expect(at.me.side).toBe('wild');

    dropEffects(at.me, ({ mad }) => mad !== undefined);
    expect(at.me.side).toBe('party');
  });

  it('has everything rolled at a disadvantage far from whoever one clings to, the nearest of its own', () => {
    const at = there();
    madWith(at, 'long', 'charm');
    const isWorse = (): boolean => {
      const { beat } = rollSave(at.battle, at.me, 'dex', 10, { name: 'y', by: undefined }, rolls([19, 20], [2, 20]));
      return beat.is === 'save' && !beat.made;
    };

    at.friend.at = 5 * 20 + 11;
    expect(isWorse()).toBe(false);
    at.friend.at = 5 * 20 + 12;
    expect(isWorse()).toBe(true);
    at.friend.dead = true;
    at.friend.at = 5 * 20 + 6;
    expect(isWorse()).toBe(true);
  });

  it('has one flee the kind that drove it mad once it sees one of them and does not save', () => {
    const at = there();
    madWith(at, 'long', 'loathing');

    dreadIt(at.battle, at.me, rolls([15, 20]));
    expect(hasCondition(at.me, 'frightened')).toBe(false);
    beginTurn(at.battle, at.me, rolls([14, 20]));
    expect(at.me.effects.find(({ condition }) => condition === 'frightened')?.from).toBe('foe');
    expect(dreadIt(at.battle, at.me, rolls([1, 20]))).toEqual([]);
  });

  it('has one dread that kind as far as it sees one, and within sixty feet where it does not', () => {
    const asked = (away: number, isWalled: boolean): boolean => {
      const at = there();
      madWith(at, 'long', 'loathing');
      at.me.at = 5 * 20;
      at.foe.at = 5 * 20 + away;
      const { cells } = at.battle.ground;
      if (isWalled) for (let row = 0; row < 20; row++) cells[row * 20 + 2] = GROUND.solid | GROUND.opaque;
      return dreadIt(at.battle, at.me, rolls([20, 20])).length > 0;
    };

    expect([asked(15, false), asked(12, true), asked(13, true)]).toEqual([true, true, false]);
  });

  it('has harm confuse one of a brittle mind for a minute that does not save', () => {
    const at = there();
    madWith(at, 'long', 'brittle');
    const harmed = (...faces: [number, number][]): boolean => {
      const beats = hurt(at.battle, at.me, [{ type: 'fire', amount: 1 }], { name: 'y' }, rolls());
      answered(at.battle, beats, rolls(...faces));
      return at.me.effects.some(({ boon }) => boon?.addled === true);
    };

    const unharmed: Beat = { is: 'hurt', who: 'me', name: 'y', amount: 0, parts: [], hp: 60, tempHp: 0 };
    expect(crackedBy(at.battle, [unharmed, { ...unharmed, amount: 5, loss: true }], rolls([1, 20]))).toEqual([]);
    expect([harmed([15, 20]), harmed([14, 20])]).toEqual([false, true]);
    const [lasting] = at.me.effects.filter(({ boon }) => boon?.addled);
    expect(lasting.until).toBe('minute');
  });
});

describe('what drives one mad', () => {
  it('is the insanity of a symbol and the calling of another plane, where the tables are gone by', () => {
    const { battle } = there();
    const of = (name: string, addled?: 'insane' | true): MadnessKind | undefined =>
      maddenedTo(battle, name, addled ? { addled } : {});

    expect([of('symbol', 'insane'), of('contact-other-plane')]).toEqual([undefined, undefined]);
    battle.maddens = true;
    expect([of('symbol', 'insane'), of('contact-other-plane'), of('confusion', true)]).toEqual([
      'short',
      'long',
      undefined,
    ]);
    battle.edition = '5.2.1';
    expect(of('symbol', 'insane')).toBeUndefined();
  });

  it('takes the place of what the spell of insanity does itself', () => {
    const at = there();
    const [me, foe] = ['me', 'foe'].map((id) => fighterIn(at.battle, id));
    const gives = { gives: { addled: 'insane', until: 'minute' } } as const;
    const insane = (): Beat[] =>
      inflict(at.battle, foe, me, gives, { name: 'symbol', by: 'foe' }, {}, rolls([1, 100], [4, 10]));

    insane();
    expect([isMad(me), me.effects.map(({ boon }) => boon?.addled)]).toEqual([false, ['insane']]);
    dropEffects(me, () => true);
    at.battle.maddens = true;
    insane();
    expect([isMad(me), me.effects.some(({ boon }) => boon?.addled === 'insane')]).toEqual([true, false]);
  });

  it('is calling another plane and failing to keep one’s mind, for tens of hours', () => {
    const cast = (isByTables: boolean): Fighter => {
      const battle = battleOf([['me', casterOf({ 'contact-other-plane': 5 }, { hp: 90 }), 5, 5]], { edition: '5.1' });
      const me = fighterIn(battle, 'me');
      battle.turn = '';
      if (isByTables) battle.maddens = true;
      const { key } = asideUsesOf(battle, me).find(({ name }) => name === 'contact-other-plane')!;
      const harm = Array.from({ length: 6 }, (): [number, number] => [3, 6]);
      const asked = { of: ['foes'], words: [] } as const;
      expect(doAside(battle, me, { key, asked }, rolls([1, 20], ...harm, [15, 100], [2, 10]))).not.toBeNull();
      return me;
    };

    const [plain, mad] = [cast(false), cast(true)];
    expect([plain.hp < 90, isMad(plain)]).toEqual([true, false]);
    expect([mad.hp < 90, isMad(mad)]).toEqual([true, true]);
    expect(mad.effects.find((one) => one.mad)).toMatchObject({
      name: 'madness-phantoms',
      turns: 20 * ROUNDS_AN_HOUR,
    });
  });
});

describe('getting over madness', () => {
  it('is by lesser restoration but for what lasts till cured, and by the greater always', () => {
    const cured = (kind: MadnessKind, of: MadnessId, id: string): boolean => {
      const at = there();
      madWith(at, kind, of);
      return cures(at.battle, id, at.me);
    };

    expect(
      (['lesser-restoration', 'greater-restoration', 'remove-curse'] as const).map((id) => [
        cured('short', 'dazed', id),
        cured('long', 'mute', id),
        cured('indefinite', 'lying', id),
      ])
    ).toEqual([
      [true, true, false],
      [true, true, true],
      [false, false, false],
    ]);
  });

  it('is by what is against what it came of besides', () => {
    const of = (source: 'curse' | 'evil', id: string): boolean => {
      const at = there();
      goMad(at.battle, at.me, 'indefinite', { name: 'x', source }, rolls([32, 100]));
      return cures(at.battle, id, at.me);
    };

    expect([of('curse', 'remove-curse'), of('evil', 'dispel-evil-and-good')]).toEqual([true, true]);
    expect([of('evil', 'remove-curse'), of('curse', 'dispel-evil-and-good')]).toEqual([false, false]);
  });

  it('is held off by calmed emotions for as long as they are, and comes back after', () => {
    const at = there();
    madWith(at, 'short', 'dazed');
    grant(
      at.battle,
      at.me,
      { stillsMad: true, suspends: 'later' },
      { name: 'calm-emotions', by: 'friend', turns: 10 },
      rolls()
    );

    expect([isMad(at.me), hasCondition(at.me, 'stunned')]).toEqual([false, false]);
    dropEffects(at.me, ({ name }) => name === 'calm-emotions');
    expect([isMad(at.me), hasCondition(at.me, 'stunned')]).toEqual([true, true]);
  });
});
