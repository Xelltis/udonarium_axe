import { readsThoughts } from '@axe/domain/rules5e/bared-thoughts';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, hasSight, openGround } from '@axe/domain/rules5e/battle-ground';
import { canSee, speedOf } from '@axe/domain/rules5e/conditions';
import { findingsOf } from '@axe/domain/rules5e/finding';
import { bring, grant, hurt, inflict } from '@axe/domain/rules5e/harm';
import { impededBy, swimsHard } from '@axe/domain/rules5e/immersion';
import { magicItemOf, potionOf } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isKnownTo } from '@axe/domain/rules5e/sensing';
import { eyesOf, isWatched } from '@axe/domain/rules5e/spell-eyes';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 20;
const HARDY = { hp: 200 };

interface Given {
  battle: Battle;
  mage: Fighter;
  one: Fighter;
  foe: Fighter;
}

/** One whom a mage beside it has cast a spell on, with a foe next to it. */
function given(edition: RulesEdition, spell: string, creature: Partial<Creature> = {}, depth = 0): Given {
  const ground = openGround(COLS, COLS);
  if (depth > 0) ground.waters = new Map(Array.from(ground.cells, (_, at) => [at, depth]));
  const battle = battleOf(
    [
      ['mage', casterOf({ [spell]: 9 }, HARDY), 4, 5],
      ['one', dummy({ ...HARDY, ...creature }), 5, 5],
      ['foe', dummy(HARDY), 6, 5],
    ],
    { edition, ground }
  );
  const [mage, one, foe] = battle.fighters;
  const use = usesOf(battle, mage, 'action').find(({ cast }) => cast?.spell.id === spell)!;
  perform(battle, mage, use, { targets: ['one'] }, rolls());
  return { battle, mage, one, foe };
}

const lostTo = ({ battle, one, foe }: Given, type: 'slashing' | 'fire', magical: boolean): number => {
  const before = one.hp;
  hurt(battle, one, [{ type, amount: 20 }], { name: 'x', by: foe.id, magical }, rolls());
  return before - one.hp;
};

describe('skin as hard as stone', () => {
  it('halves the harm of steel no magic deals by the older rules, and of any steel by the newer', () => {
    const lost = EDITIONS.map((edition) => {
      const at = given(edition, 'stoneskin');
      return [lostTo(at, 'slashing', false), lostTo(at, 'slashing', true), lostTo(at, 'fire', false)];
    });
    expect(lost).toEqual([
      [10, 20, 20],
      [10, 10, 20],
    ]);
  });
});

describe('moving as one likes', () => {
  const CLUB = dummy().actions![0] as AttackAction;
  const BOW: AttackAction = { ...CLUB, name: 'Longbow', to: 'ranged', range: [150, 600] };
  const FAR = { far: true, long: false };

  it('gets about and strikes under water as on land by the older rules', () => {
    const { battle, one, foe } = given('5.1', 'freedom-of-movement', {}, 30);
    expect([swimsHard(battle, one, one.at), swimsHard(battle, foe, foe.at)]).toEqual([false, true]);
    const melee = { far: false, long: false };
    expect([impededBy(battle, one, foe, CLUB, melee), impededBy(battle, foe, one, CLUB, melee)]).toEqual([
      undefined,
      'worse',
    ]);
    expect([impededBy(battle, one, foe, BOW, FAR), impededBy(battle, foe, one, BOW, FAR)]).toEqual([
      undefined,
      'worse',
    ]);
    expect(impededBy(battle, one, foe, BOW, { far: true, long: true })).toBeUndefined();
  });

  it('swims as fast as it walks by the newer, its shots none the better for it', () => {
    const { battle, one, foe } = given('5.2.1', 'freedom-of-movement', {}, 30);
    expect([speedOf(battle, one, 'swim'), speedOf(battle, foe, 'swim')]).toEqual([30, 0]);
    expect(swimsHard(battle, one, one.at)).toBe(false);
    expect(impededBy(battle, one, foe, CLUB, { far: false, long: false })).toBeUndefined();
    expect(impededBy(battle, one, foe, BOW, FAR)).toBe('worse');
  });
});

describe('flying by a spell', () => {
  it.each(EDITIONS)('is held aloft by that with no speed left, by %s', (edition) => {
    const { battle, one } = given(edition, 'fly');
    expect(speedOf(battle, one)).toBe(60);
    one.up = 30;
    bring(battle, one, { is: 'restrained' }, { name: 'x', by: 'foe' });
    settleStanding(battle, rolls());
    expect(one.up).toBe(30);
  });

  it.each(EDITIONS)('falls as the spell is over all the same, by %s', (edition) => {
    const { battle, one } = given(edition, 'fly');
    one.up = 30;
    one.effects = [];
    settleStanding(battle, rolls());
    expect(one.up).toBeUndefined();
  });

  it.each(EDITIONS)('flies by a potion as fast as it walks, and hovers, by %s', (edition) => {
    expect(potionOf(magicItemOf('potion-of-flying')!, edition)).toMatchObject({
      gives: { fly: 'speed', hovers: true },
    });
  });
});

describe('a mind closed by a spell', () => {
  it.each(EDITIONS)('is dealt no psychic damage and charmed by nobody, by %s', (edition) => {
    const { battle, one } = given(edition, 'mind-blank');
    hurt(battle, one, [{ type: 'psychic', amount: 20 }], { name: 'x', by: 'foe' }, rolls());
    bring(battle, one, { is: 'charmed' }, { name: 'x', by: 'foe' });
    expect([one.hp, one.effects.length]).toEqual([200, 1]);
  });

  it.each(EDITIONS)('has nothing told of what it feels or thinks, by %s', (edition) => {
    const { battle, one, foe } = given(edition, 'mind-blank');
    const from = { name: 'Heart Sight', by: 'one' };
    const read = (whom: Fighter) => inflict(battle, one, whom, { reads: 'alignment' }, from, {}, rolls());
    expect(read(foe)).toContainEqual(expect.objectContaining({ is: 'reads', who: 'foe' }));
    expect(inflict(battle, foe, one, { reads: 'alignment' }, { ...from, by: 'foe' }, {}, rolls())).toEqual([
      { is: 'unmoved', who: 'one', name: 'Heart Sight' },
    ]);
    grant(battle, one, { bared: 30 }, { name: 'probe', by: 'foe' }, rolls());
    grant(battle, one, { tracked: true }, { name: 'track', by: 'foe' }, rolls());
    expect(one.effects.map(({ name }) => name)).toEqual(['mind-blank']);
  });

  it.each(EDITIONS)('is laid bare no longer to one who read it before, by %s', (edition) => {
    const { battle, one, foe } = given(edition, 'mind-blank');
    one.effects.push({ name: 'detect-thoughts', from: 'foe', boon: { bared: 30 } });
    expect(readsThoughts(battle, foe, 'insight', 'one')).toBe(false);
    one.effects = one.effects.filter(({ name }) => name !== 'mind-blank');
    expect(readsThoughts(battle, foe, 'insight', 'one')).toBe(true);
  });

  it.each(EDITIONS)('is not known where it is by what was laid on it before, by %s', (edition) => {
    const { battle, one, foe } = given(edition, 'mind-blank');
    one.effects.push({ name: 'track', from: 'foe', boon: { tracked: true } });
    one.effects.push({ name: 'veil', from: 'one', condition: 'invisible' });
    expect(canSee(battle, foe, one)).toBe(false);
    one.effects = one.effects.filter(({ name }) => name !== 'mind-blank');
    expect(canSee(battle, foe, one)).toBe(true);
  });

  it.each(EDITIONS)('is found by no spell that looks for a kind or for magic, by %s', (edition) => {
    const { battle, one, foe } = given(edition, 'mind-blank');
    const closed = [...one.effects];
    const finds = [{ sort: 'magic', feet: 30 } as const, { way: 'humanoid', feet: 1000 } as const];
    const kept = { name: 'bless', from: 'one', boon: { ac: 1 } };
    one.effects.push(kept);
    closed.push(kept);
    foe.effects.push({ name: 'locate-creature', from: 'foe', boon: { finds } });
    battle.fighters = [one, foe];
    const found = () =>
      findingsOf(battle, foe).map((each) => ('sort' in each ? each.sort : each.feet === undefined ? 'none' : 'kind'));
    expect(found()).toEqual(['none']);
    one.effects = [kept];
    expect(found()).toEqual(['magic', 'kind']);
    one.effects = closed;
  });

  it('is felt for by no spell by the older rules, and by nothing magic by the newer', () => {
    const known = EDITIONS.map((edition) => {
      const { battle, one, foe } = given(edition, 'mind-blank', { type: 'fiend' });
      const by = (name: string, heard?: true) => {
        const knows = { kinds: ['fiend' as const], feet: 60, through: true, ...(heard ? { heard } : {}) };
        foe.effects = [{ name, from: 'foe', boon: { knows } }];
        return isKnownTo(battle, foe, one);
      };
      return [by('detect-evil-and-good'), by('Divine Sense'), by('Blindsense', true)];
    });
    expect(known).toEqual([
      [false, true, true],
      [false, false, true],
    ]);
  });

  it.each(EDITIONS)('is watched by no eye a spell has put somewhere, by %s', (edition) => {
    const { battle, mage, one, foe } = given(edition, 'mind-blank');
    const spot = { at: 10, span: 1 };
    battle.standing.push({ spell: 'arcane-eye', from: mage.id, centre: 10, eye: { dark: 30 } } as never);
    expect([
      eyesOf(battle).length,
      hasSight(battle.ground, spot, one),
      feetBetween(battle.ground.grid, spot, one) > 0,
    ]).toEqual([1, true, true]);
    expect([isWatched(battle, foe), isWatched(battle, one)]).toEqual([true, false]);
  });

  it('is seen through the eyes of no other by the newer rules', () => {
    const seen = EDITIONS.map((edition) => {
      const { battle, one, foe } = given(edition, 'mind-blank');
      const pet = { ...fighterIn(battle, 'mage'), id: 'foePet', side: 'foes' as const, effects: [] };
      battle.fighters.push(pet);
      foe.effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
      expect(canSee(battle, foe, one)).toBe(false);
      foe.effects.push({ name: 'y', from: 'foe', boon: { through: { who: 'foePet' } } });
      expect(canSee(battle, foe, battle.fighters[0])).toBe(true);
      return canSee(battle, foe, one);
    });
    expect(seen).toEqual([true, false]);
  });

  it('is marked by no spell of divination by the older rules, and by the newer is given no word to follow', () => {
    const tried = (edition: RulesEdition, spell: string, by = 'foe') => {
      const { battle, one } = given(edition, 'mind-blank');
      const caster = fighterIn(battle, by);
      caster.creature = casterOf({ [spell]: 1 }, HARDY);
      caster.spent = freshTurn();
      const use = (['action', 'bonus'] as const)
        .flatMap((as) => usesOf(battle, caster, as))
        .find(({ cast }) => cast?.spell.id === spell)!;
      perform(battle, caster, use, { targets: ['one'] }, rolls([1, 20]));
      return one.effects.some(({ name }) => name === spell);
    };
    expect(EDITIONS.map((edition) => tried(edition, 'hunters-mark'))).toEqual([false, true]);
    for (const by of ['mage', 'one'])
      expect(EDITIONS.map((edition) => tried(edition, 'guidance', by))).toEqual([false, true]);
    expect(EDITIONS.map((edition) => tried(edition, 'command'))).toEqual([true, false]);
  });
});
