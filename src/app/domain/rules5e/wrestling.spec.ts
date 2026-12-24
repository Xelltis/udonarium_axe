import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { GRAPPLE, PIN, UNARMED } from '@axe/domain/rules5e/grappling';
import { doByHand, HAND_WALK, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import { FEATS } from '@axe/domain/rules5e/roles/feats';
import type { Creature, CreatureSize, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const PINS = 'action/deed/Pin';
const GRAB = 'action/deed/Grapple';
const FIST = 'action/blow/Unarmed Strike';

type Placed = Parameters<typeof battleOf>[0][number];

/** Somebody with the feat of an edition and two hands with nothing in them. */
const wrestler = (edition: RulesEdition, over: Partial<Creature> = {}): Creature =>
  dummy({
    hp: 200,
    scores: [13, 10, 10, 10, 10, 10],
    actions: [],
    traits: [FEATS[edition].find(({ id }) => id === 'grappler')!.trait],
    ...over,
  });

function fight(edition: RulesEdition, me: Creature, foe: Partial<Creature> = {}, more: Placed[] = []) {
  const battle = battleOf([['me', me, 5, 5], ['foe', dummy({ hp: 200, ...foe }), 6, 5], ...more], { edition });
  for (const one of battle.fighters) one.reacted = true;
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** Does something by hand as the first of a turn, at the foe. */
function does(battle: Battle, me: Fighter, key: string, ...dice: [number, number][]): Beat[] | null {
  me.spent = freshTurn();
  return doByHand(battle, me, { key, targets: ['foe'] }, rolls(...dice));
}

/** Has somebody take hold of the foe, winning the contest by the older rules and seeing it fail by the newer. */
const grab = (battle: Battle, me: Fighter): Beat[] | null =>
  does(
    battle,
    me,
    GRAB,
    ...(battle.edition === '5.1'
      ? ([
          [20, 20],
          [1, 20],
        ] as [number, number][])
      : ([[1, 20]] as [number, number][]))
  );

const modeOf = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'attack' && beat.roll ? [beat.roll.mode] : []));
const uses = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'use' ? [beat.name] : []));
const offered = (battle: Battle, who: Fighter): string[] =>
  handUsesOf(battle, who).flatMap(({ key, isReady }) => (isReady ? [key] : []));

describe('one that has learnt to wrestle', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'strikes the better at whom it has hold of, and at nobody else (%s)',
    (edition) => {
      const { battle, me } = fight(edition, wrestler(edition));
      expect(modeOf(does(battle, me, FIST))).toEqual(['plain']);
      grab(battle, me);
      expect(modeOf(does(battle, me, FIST))).toEqual(['advantage']);
      const other = fight(edition, dummy({ actions: [] }));
      grab(other.battle, other.me);
      expect(modeOf(does(other.battle, other.me, FIST))).toEqual(['plain']);
    }
  );
});

describe('pinning somebody', () => {
  it('is for one that has learnt to by the older rules, at whom it has hold of and has not pinned yet', () => {
    const { battle, me } = fight('5.1', wrestler('5.1'));
    expect(offered(battle, me)).not.toContain(PINS);
    grab(battle, me);
    me.spent = freshTurn();
    expect(offered(battle, me)).toContain(PINS);
    does(battle, me, PINS, [20, 20], [1, 20]);
    me.spent = freshTurn();
    expect(does(battle, me, PINS)).toBeNull();
    for (const [edition, whose] of [
      ['5.1', dummy({ actions: [] })],
      ['5.2.1', wrestler('5.2.1')],
    ] as const) {
      const other = fight(edition, whose);
      grab(other.battle, other.me);
      other.me.spent = freshTurn();
      expect(offered(other.battle, other.me)).not.toContain(PINS);
    }
  });

  it('is another contest, and has both be restrained where it is won', () => {
    for (const isWon of [true, false]) {
      const { battle, me, foe } = fight('5.1', wrestler('5.1'));
      grab(battle, me);
      const beats = does(battle, me, PINS, [isWon ? 20 : 1, 20], [isWon ? 1 : 20, 20]);
      expect(uses(beats)).toEqual([PIN]);
      expect([me, foe].map((one) => hasCondition(one, 'restrained'))).toEqual([isWon, isWon]);
      expect(speedOf(battle, me) > 0).toBe(!isWon);
    }
  });

  it('is over for both as the hold is, whichever way that ends', () => {
    for (const ends of [
      ({ battle, me }: ReturnType<typeof fight>) => doByHand(battle, me, { key: 'release/foe' }, rolls()),
      ({ battle, foe }: ReturnType<typeof fight>) => {
        battle.turn = 'foe';
        foe.spent = freshTurn();
        return doByHand(battle, foe, { key: 'action/plain/escape' }, rolls([20, 20], [20, 20], [20, 20]));
      },
    ]) {
      const at = fight('5.1', wrestler('5.1'), { scores: [30, 10, 10, 10, 10, 10] });
      grab(at.battle, at.me);
      does(at.battle, at.me, PINS, [20, 20], [1, 20]);
      expect(hasCondition(at.foe, 'restrained')).toBe(true);
      expect(ends(at)).not.toBeNull();
      expect([at.me, at.foe].flatMap(({ effects }) => effects.map(({ name }) => name))).toEqual([]);
    }
  });

  it('leaves whatever else holds somebody fast as it is', () => {
    const { battle, me, foe } = fight('5.1', wrestler('5.1'));
    bring(battle, foe, { is: 'restrained' }, { name: 'Web', by: 'me' });
    doByHand(battle, me, { key: 'action/plain/dodge' }, rolls());
    expect(hasCondition(foe, 'restrained')).toBe(true);
  });

  it('is worth it to one left to itself only with two more of its side beside that one', () => {
    const worth = [1, 2].map((count) => {
      const more = [7, 6].slice(0, count).map((col, nth): Placed => [`friend${nth}`, dummy({ hp: 50 }), col, 6]);
      const { battle, me } = fight('5.1', wrestler('5.1'), {}, more);
      grab(battle, me);
      me.spent = freshTurn();
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === PIN)!;
      return bestAim(battle, me, use, temperOf(me)).worth > 0;
    });
    expect(worth).toEqual([false, true]);
  });
});

describe('taking hold of somebody along with an unarmed strike', () => {
  const punch = (over: Partial<Creature> = {}, foe: Partial<Creature> = {}, ...dice: [number, number][]) => {
    const at = fight('5.2.1', wrestler('5.2.1', over), foe);
    return { ...at, beats: does(at.battle, at.me, FIST, ...dice) };
  };

  it('comes with a hit, and deals the damage as well', () => {
    const { beats, foe } = punch({}, {}, [15, 20], [1, 20]);
    expect(uses(beats)).toEqual([GRAPPLE]);
    expect([hasCondition(foe, 'grappled'), foe.hp < foe.maxHp]).toEqual([true, true]);
    expect(uses(punch({}, {}, [2, 20]).beats)).toEqual([]);
    expect(hasCondition(punch({}, {}, [15, 20], [20, 20]).foe, 'grappled')).toBe(false);
  });

  it('comes with no other blow, and not with one at somebody held already', () => {
    const club = dummy().actions!;
    const armed = fight('5.2.1', wrestler('5.2.1', { actions: club }));
    const [{ name }] = club;
    expect(uses(does(armed.battle, armed.me, `action/blow/${name}`, [15, 20], [1, 20]))).toEqual([]);
    const { battle, me } = fight('5.2.1', wrestler('5.2.1'));
    grab(battle, me);
    expect(uses(does(battle, me, FIST, [15, 20]))).toEqual([]);
  });

  it('has a weapon put away for it where that leaves no hand free', () => {
    const club = dummy().actions!;
    const { battle, me } = fight('5.2.1', wrestler('5.2.1', { actions: club, tags: ['shield'] }));
    const beats = does(battle, me, FIST, [15, 20], [1, 20]);
    expect(beats?.filter(({ is }) => is === 'stow')).toEqual([{ is: 'stow', who: 'me' }]);
    expect(uses(beats)).toEqual([GRAPPLE]);
  });

  it('is nothing for one that has not learnt to, nor at one too large', () => {
    expect(uses(punch({ traits: [] }, {}, [15, 20]).beats)).toEqual([]);
    const sizes: CreatureSize[] = ['large', 'huge'];
    expect(sizes.map((size) => uses(punch({}, { size }, [15, 20]).beats))).toEqual([[GRAPPLE], []]);
  });

  it('is done once in a turn, and not by a strike of another action than the attack', () => {
    const fist = {
      kind: 'attack',
      name: UNARMED,
      text: '',
      as: 'melee',
      to: 'melee',
      bonus: 4,
      reach: 5,
      hit: { damage: [{ dice: '1', type: 'bludgeoning' }] },
    } as never;
    const twice = {
      kind: 'multi',
      name: 'Extra Attack',
      text: '',
      steps: [{ times: 2, of: [UNARMED] }],
      attackAction: true,
    } as never;
    const { battle, me } = fight('5.2.1', wrestler('5.2.1', { actions: [twice, fist], bonus: [fist] }));
    me.spent = freshTurn();
    const strike = () => doByHand(battle, me, { key: FIST, targets: ['foe'] }, rolls([15, 20], [20, 20]));
    doByHand(battle, me, { key: 'action/deed/Extra Attack' }, rolls());
    expect([strike(), strike()].map(uses)).toEqual([[GRAPPLE], []]);
    me.spent = freshTurn();
    expect(uses(doByHand(battle, me, { key: `bonus/blow/${UNARMED}`, targets: ['foe'] }, rolls([15, 20])))).toEqual([]);
  });

  it('is what one left to itself does as well', () => {
    const { battle, me, foe } = fight('5.2.1', wrestler('5.2.1'));
    me.spent = freshTurn();
    const beats: Beat[] = [];
    const draw = rolls([15, 20], [1, 20]);
    for (let step = takeStep(battle, me, draw); step; step = takeStep(battle, me, draw)) beats.push(...step);
    expect([uses(beats), hasCondition(foe, 'grappled')]).toEqual([[GRAPPLE], true]);
  });
});

describe('bringing along whom it holds', () => {
  it.each([
    ['5.2.1', 'medium', true, 5],
    ['5.2.1', 'medium', false, 10],
    ['5.2.1', 'large', true, 10],
    ['5.1', 'medium', true, 10],
  ] as const)('costs (%s, %s, learnt to wrestle: %s) %d feet a step', (edition, size, isLearnt, feet) => {
    const { battle, me } = fight(edition, wrestler(edition, isLearnt ? {} : { traits: [] }), { size });
    grab(battle, me);
    me.spent = freshTurn();
    expect(doByHand(battle, me, { key: HAND_WALK, to: me.at - 1 }, rolls())).not.toBeNull();
    expect(me.spent.feet).toBe(feet);
  });
});
