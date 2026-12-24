import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { bestPlan, outlookOf, temperOf } from '@axe/domain/rules5e/choose';
import { chancePastImages, imagesOf } from '@axe/domain/rules5e/mirror-images';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const IMAGE = 'mirror-image';
const COLS = 20;
type Dice = [number, number][];
type Senses = NonNullable<Creature['senses']>;
const d20 = (...faces: number[]): Dice => faces.map((face) => [face, 20]);
const d6 = (...faces: number[]): Dice => faces.map((face) => [face, 6]);

/** A caster of the spell, quick and well armoured, with a foe beside it, once it has cast the spell. */
function room(
  edition: RulesEdition,
  { foe = {}, caster = {}, dark = false }: { foe?: Partial<Creature>; caster?: Partial<Creature>; dark?: boolean } = {}
): { battle: Battle; a: Fighter; foe: Fighter } {
  const ground = openGround(COLS, COLS);
  if (dark) ground.cells.fill(GROUND.dark);
  const battle = battleOf(
    [
      ['a', casterOf({ [IMAGE]: 2 }, { hp: 60, ac: 18, scores: [10, 14, 10, 10, 16, 10], ...caster }), 5, 5],
      ['foe', dummy({ hp: 60, ...foe }), 6, 5],
    ],
    { edition, ground }
  );
  const a = fighterIn(battle, 'a');
  battle.turn = 'a';
  perform(
    battle,
    a,
    usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === IMAGE)!,
    {},
    rolls()
  );
  battle.turn = 'foe';
  return { battle, a, foe: fighterIn(battle, 'foe') };
}

const club = ({ creature }: Fighter): AttackAction => creature.actions![0] as AttackAction;

/** Has the foe strike the caster with its club, whose bonus is four. */
function strikes({ battle, a, foe }: ReturnType<typeof room>, ...dice: Dice): Beat[] {
  return strike(battle, foe, club(foe), a, rolls(...dice));
}
const struck = (beats: Beat[]): Extract<Beat, { is: 'attack' }> => {
  const [found] = beats.filter((beat) => beat.is === 'attack');
  return found ?? expect.fail('no attack');
};
const thrown = (beats: Beat[]): Beat[] => beats.filter((beat) => beat.is === 'mirrored' || beat.is === 'imageLost');

describe('the duplicates of the older rules', () => {
  it.each([
    [3, 6],
    [2, 8],
    [1, 11],
  ])('draw an attack to one of them by a die before it is rolled: %i of them on %i or more', (count, least) => {
    const at = room('5.1');
    for (let left = 3; left > count; left--) strikes(at, ...d20(20, 15));
    expect(imagesOf(at.a)).toBe(count);
    const spared = strikes(at, ...d20(least - 1, 19), ...d6(3));
    expect(thrown(spared)).toEqual([
      { is: 'mirrored', who: 'a', faces: [least - 1], sides: 20, least, isImage: false },
    ]);
    expect([struck(spared).ac, dealtTo(spared, 'a'), imagesOf(at.a)]).toEqual([18, { bludgeoning: 5 }, count]);
    const { hp } = at.a;
    const drawn = strikes(at, ...d20(least, 8));
    expect(thrown(drawn)).toEqual([
      { is: 'mirrored', who: 'a', faces: [least], sides: 20, least, isImage: true },
      { is: 'imageLost', who: 'a', left: count - 1 },
    ]);
    expect([struck(drawn).ac, struck(drawn).hit, at.a.hp, imagesOf(at.a)]).toEqual([12, true, hp, count - 1]);
  });

  it('are hit by ten and their dexterity alone, behind what cover there is, and are there still once missed', () => {
    const at = room('5.1');
    const missed = strikes(at, ...d20(20, 7));
    expect([struck(missed).ac, struck(missed).hit, imagesOf(at.a), at.a.hp]).toEqual([12, false, 3, 60]);
    expect(thrown(missed)).toHaveLength(1);
    at.a.effects.push({ name: 'x', from: 'a', boon: { cover: 2 } });
    expect(struck(strikes(at, ...d20(20, 7))).ac).toBe(14);
  });

  it('are drawn to by a spell that is an attack, but not by a spell that asks a save', () => {
    const at = room('5.1', { foe: { ...casterOf({ 'guiding-bolt': 1, 'sacred-flame': 0 }), hp: 60 } });
    const casts = (spell: string, ...dice: Dice): Beat[] => {
      at.foe.spent.action = false;
      const use = usesOf(at.battle, at.foe, 'action').find(({ cast }) => cast?.spell.id === spell)!;
      return perform(at.battle, at.foe, use, { targets: ['a'] }, rolls(...dice));
    };
    expect(thrown(casts('guiding-bolt', ...d20(6, 19, 19)))).toHaveLength(2);
    const asked = casts('sacred-flame', [5, 8], ...d20(1));
    expect([thrown(asked), dealtTo(asked, 'a'), imagesOf(at.a)]).toEqual([[], { radiant: 5 }, 2]);
  });
});

describe('the duplicates of the newer rules', () => {
  it('take a blow that has hit where any of a die for each comes to three or more, all of which are thrown', () => {
    const at = room('5.2.1');
    const taken = strikes(at, ...d20(14), ...d6(1, 3, 2));
    expect([struck(taken).ac, struck(taken).hit]).toEqual([18, true]);
    expect(thrown(taken)).toEqual([
      { is: 'mirrored', who: 'a', faces: [1, 3, 2], sides: 6, least: 3, isImage: true },
      { is: 'imageLost', who: 'a', left: 2 },
    ]);
    expect(at.a.hp).toBe(60);
    const through = strikes(at, ...d20(14), ...d6(2, 2), ...d6(3));
    expect(thrown(through)).toEqual([{ is: 'mirrored', who: 'a', faces: [2, 2], sides: 6, least: 3, isImage: false }]);
    expect([dealtTo(through, 'a'), imagesOf(at.a)]).toEqual([{ bludgeoning: 5 }, 2]);
  });

  it('are nothing to a blow that misses', () => {
    const at = room('5.2.1');
    expect(thrown(strikes(at, ...d20(13)))).toEqual([]);
    expect(imagesOf(at.a)).toBe(3);
  });
});

describe('the duplicates of either', () => {
  it.each(['5.1', '5.2.1'] as const)('are gone with the last of them, and the spell with them (%s)', (edition) => {
    const at = room(edition);
    const last = [1, 2, 3].flatMap(() =>
      edition === '5.1' ? strikes(at, ...d20(20, 15)) : strikes(at, ...d20(19), ...d6(3, 3, 3))
    );
    expect(last).toContainEqual({ is: 'imageLost', who: 'a', left: 0 });
    expect(last.filter((beat) => beat.is === 'boon')).toEqual([{ is: 'boon', who: 'a', name: IMAGE, on: false }]);
    expect([at.a.effects.some(({ name }) => name === IMAGE), at.a.hp]).toEqual([false, 60]);
    expect(dealtTo(strikes(at, ...d20(19), ...d6(3)), 'a')).toEqual({ bludgeoning: 5 });
  });

  it.each(['5.1', '5.2.1'] as const)('have a telling blow at one of them come to nothing (%s)', (edition) => {
    const at = room(edition);
    const beats = edition === '5.1' ? strikes(at, ...d20(20, 20)) : strikes(at, ...d20(20), ...d6(1, 1, 6));
    expect([dealtTo(beats, 'a'), at.foe.spent.hit, imagesOf(at.a)]).toEqual([{}, undefined, 2]);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'have nothing come of a blow at one of them that comes of one landing (%s)',
    (edition) => {
      const come = (isImage: boolean): unknown[] => {
        const at = room(edition, { foe: { traits: [{ name: 'Opening', text: '', onCrit: 'Lunge' }] } });
        at.a.creature.traits = [{ name: 'Fending', text: '', does: 'fendsOff' }];
        const older = d20(isImage ? 20 : 1, 20);
        const face = isImage ? 6 : 1;
        strikes(at, ...(edition === '5.1' ? older : [...d20(20), ...d6(face, face, face)]));
        return [at.foe.spent.opened?.map(({ name }) => name), at.foe.effects.some(({ name }) => name === 'Fending')];
      };
      expect([come(false), come(true)]).toEqual([
        [['Lunge'], true],
        [undefined, false],
      ]);
    }
  );

  it('take in nobody who is blinded, nor who makes out what is there but by its eyes', () => {
    const past = (edition: RulesEdition, senses: Senses | undefined, change?: (foe: Fighter) => void): number => {
      const at = room(edition, { foe: senses ? { senses } : {} });
      change?.(at.foe);
      return chancePastImages(at.battle, at.foe, at.a);
    };
    const blinded = (foe: Fighter): void => void foe.effects.push({ name: 'x', from: 'a', condition: 'blinded' });
    const farther = (foe: Fighter): void => void (foe.at += 6);
    expect([past('5.1', undefined), past('5.1', undefined, blinded)]).toEqual([0.25, 1]);
    expect([past('5.1', { blindsight: 10 }), past('5.1', { truesight: 10 })]).toEqual([1, 1]);
    expect([past('5.1', { blindsight: 10 }, farther), past('5.1', { tremorsense: 60 })]).toEqual([0.25, 0.25]);
    const newer = past('5.2.1', undefined);
    expect(newer).toBeCloseTo(1 / 27);
    expect([past('5.2.1', undefined, blinded), past('5.2.1', { blindsight: 10 }, farther)]).toEqual([1, 1]);
    const lent = (foe: Fighter): void => {
      foe.effects.push({ name: 'y', from: 'foe', boon: { through: { who: 'a' } } });
    };
    const both = (foe: Fighter): void => [blinded, lent].forEach((change) => change(foe));
    expect([past('5.2.1', undefined, lent), past('5.2.1', undefined, both)]).toEqual([newer, 1]);
    expect([past('5.2.1', { truesight: 10 }), past('5.2.1', { tremorsense: 60 })]).toEqual([1, newer]);
  });

  it('take in nobody in the dark, and by the newer rules one before whom their maker is unseen by a spell', () => {
    const past = (edition: RulesEdition, dark: boolean): number => {
      const at = room(edition, { dark });
      if (!dark) at.a.effects.push({ name: 'x', from: 'a', condition: 'invisible' });
      return chancePastImages(at.battle, at.foe, at.a);
    };
    expect([past('5.1', true), past('5.2.1', true), past('5.1', false)]).toEqual([1, 1, 1]);
    expect(past('5.2.1', false)).toBeLessThan(1);
  });
});

describe('what the duplicates are reckoned to come to', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'is the less likely a blow the more there are, for a foe they take in (%s)',
    (edition) => {
      const at = room(edition);
      const chance = (): number => outlookOf(at.battle, at.foe, club(at.foe), at.a).chance;
      const first = chance();
      const odds = [chancePastImages(at.battle, at.foe, at.a)];
      for (let left = 2; left >= 0; left--) {
        for (const one of at.a.effects) if (one.boon?.images) one.boon = { ...one.boon, images: left };
        odds.push(chancePastImages(at.battle, at.foe, at.a));
      }
      expect(odds).toEqual(
        edition === '5.1' ? [0.25, 0.35, 0.5, 1] : [1 / 27, 1 / 9, 1 / 3, 1].map((one) => expect.closeTo(one, 6))
      );
      expect(first).toBeCloseTo(chance() * odds[0]);
    }
  );

  it('is worth casting them before foes with eyes, and not before those they are nothing to', () => {
    const plans = (senses: Senses | undefined): boolean => {
      const battle = battleOf(
        [
          ['a', casterOf({ [IMAGE]: 2 }, { hp: 60, ac: 18 }), 5, 5],
          ['foe', dummy({ hp: 60, ...(senses ? { senses } : {}) }), 7, 5],
        ],
        { edition: '5.2.1' }
      );
      const a = fighterIn(battle, 'a');
      a.creature.actions = a.creature.actions?.filter(({ kind }) => kind === 'spells');
      const plan = bestPlan(battle, a, 'action', 30, temperOf(a));
      return plan?.use.cast?.spell.id === IMAGE;
    };
    expect([plans(undefined), plans({ blindsight: 30 })]).toEqual([true, false]);
  });

  it('is worth casting them anew once most of them are gone, and not for one of them or for none', () => {
    const plansWith = (left: number): boolean => {
      const { battle, a } = room('5.2.1', { foe: {} });
      for (const one of a.effects) if (one.boon?.images) one.boon = { ...one.boon, images: left };
      a.creature.actions = a.creature.actions?.filter(({ kind }) => kind === 'spells');
      a.used = {};
      a.spent = freshTurn();
      battle.turn = 'a';
      return bestPlan(battle, a, 'action', 0, temperOf(a))?.use.cast?.spell.id === IMAGE;
    };
    expect([1, 2, 3].map(plansWith)).toEqual([true, false, false]);
  });
});
