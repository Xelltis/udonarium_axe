import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { armourOf, hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, HIT, type Met, met, ONE, useOf } from '@axe/testing/rules5e-met';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;

/** Everything a monster left to itself does in a turn, and where the fight stands after. */
function turnOf(edition: RulesEdition, monster: string, col: number, change: (foe: Fighter) => void = () => {}) {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 2, 5],
      ['a', dummy({ hp: 500, ac: 1 }), col, 5],
    ],
    { edition }
  );
  const foe = fighterIn(battle, 'foe');
  battle.turn = 'foe';
  change(foe);
  const beats: Beat[] = [];
  for (let steps = 0; steps < 30; steps++) {
    const step = takeStep(battle, foe, rolls());
    if (!step) break;
    beats.push(...step);
  }
  return { battle, foe, beats };
}
const used = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'use' ? [beat.name] : []));
const blowsOf = (beats: readonly Beat[], name: string): number =>
  beats.filter((beat) => beat.is === 'attack' && beat.name === name).length;
const left = ({ spent }: Fighter): number => (spent.pending ?? []).reduce((sum, { times }) => sum + times, 0);

describe('a golem of clay that hastens', () => {
  it('strikes three times by the newer book in a turn it did, and twice in any other', () => {
    const times = (hastens: boolean): number => {
      const one = met('5.2.1', 'clay-golem');
      if (hastens) does(one, 'Hasten');
      does(one, 'Multiattack');
      return left(one.foe);
    };
    expect([times(false), times(true)]).toEqual([2, 3]);
  });

  it('does so first where it sees to itself, though it has nowhere to go', () => {
    const { beats } = turnOf('5.2.1', 'clay-golem', 4);
    expect(used(beats)).toEqual(['Hasten']);
    expect(blowsOf(beats, 'Slam')).toBe(3);
    const spent = turnOf('5.2.1', 'clay-golem', 4, (foe) => (foe.used['Hasten'] = 1));
    expect(blowsOf(spent.beats, 'Slam')).toBe(2);
  });

  it('is harder to hit by the older, quicker to save, and slams as a bonus action till the end of its next turn', () => {
    const one = met('5.1', 'clay-golem');
    const quick = (): string[] => usesOf(one.battle, one.foe, 'bonus').map(({ action }) => action.name);
    const { battle, foe } = one;
    const ac = armourOf(foe);
    expect(quick()).toEqual([]);
    does(one, 'Haste');
    expect([armourOf(foe) - ac, quick()]).toEqual([2, ['Slam']]);
    expect(blowsOf(does(one, 'Slam', ONE), 'Slam')).toBe(1);
    foe.spent.action = true;
    const bonus = usesOf(battle, foe, 'bonus').find(({ action }) => action.name === 'Slam');
    expect(bonus?.as).toBe('bonus');
    endTurn(battle, foe, rolls());
    foe.spent.bonus = false;
    expect(quick()).toEqual(['Slam']);
    endTurn(battle, foe, rolls());
    expect([armourOf(foe), quick()]).toEqual([ac, []]);
  });

  it('does so by the older where nobody is near enough to strike yet, and slams three times in the turn after', () => {
    const { battle, foe, beats } = turnOf('5.1', 'clay-golem', 13);
    expect([used(beats), foe.at % COLS]).toEqual([['Haste'], 6]);
    endTurn(battle, foe, rolls());
    foe.spent = { ...foe.spent, action: false, bonus: false, feet: 0, walks: 0 };
    fighterIn(battle, 'a').at = at(8, 5);
    const next: Beat[] = [];
    for (let step = takeStep(battle, foe, rolls()); step && next.length < 30; step = takeStep(battle, foe, rolls()))
      next.push(...step);
    expect(blowsOf(next, 'Slam')).toBe(3);
  });
});

describe('a dog that blinks', () => {
  const steps = (beats: readonly Beat[]): string[] =>
    beats.flatMap((beat) =>
      beat.is === 'attack' ? ['bite'] : beat.is === 'walk' && beat.how === 'step' ? ['blink'] : []
    );

  it('bites and goes, or goes and bites, by the one action of the older book', () => {
    const near = turnOf('5.1', 'blink-dog', 3);
    expect(steps(near.beats)).toEqual(['bite', 'blink']);
    expect((near.foe.at % COLS) - 3).not.toBe(-1);
    const far = turnOf('5.1', 'blink-dog', 14, (foe) => (foe.creature = { ...foe.creature, speed: { walk: 20 } }));
    expect(steps(far.beats)).toEqual(['blink', 'bite']);
  });

  it('may do either of the two first by a hand, and neither twice', () => {
    const one = met('5.1', 'blink-dog', { ac: 1 });
    const { battle, foe } = one;
    battle.turn = 'foe';
    const open = (): string[] =>
      handUsesOf(battle, foe).flatMap(({ name, isReady, as }) =>
        isReady && as === 'action' && ['Bite', 'Teleport (Blink)', 'Teleport'].includes(name) ? [name] : []
      );
    expect(open().sort()).toEqual(['Bite', 'Teleport']);
    const key = handUsesOf(battle, foe).find(({ name }) => name === 'Teleport')!.key;
    doByHand(battle, foe, { key }, rolls());
    expect(open().sort()).toEqual(['Bite', 'Teleport (Blink)']);
    const blink = handUsesOf(battle, foe).find(({ name }) => name === 'Teleport (Blink)')!;
    expect(blink.asks).toBe('place');
    doByHand(battle, foe, { key: blink.key, at: at(8, 8) }, rolls());
    expect([foe.at, open()]).toEqual([at(8, 8), ['Bite']]);
  });

  it('may not blink without what has it, nor count that as an attack of several', () => {
    const one = met('5.1', 'blink-dog');
    expect(useOf(one, 'Teleport (Blink)')).toBeUndefined();
    one.foe.used['Teleport'] = 1;
    expect(useOf(one, 'Teleport')).toBeUndefined();
  });
});

describe('looking about at the end of the turn of another', () => {
  /** An aboleth with nothing but that to do, and one hidden from it. */
  const lurked = (hidden: boolean): { battle: Battle; foe: Fighter } => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('aboleth'), 2, 5],
        ['a', dummy({ hp: 500 }), 12, 5],
      ],
      { edition: '5.1' }
    );
    const foe = fighterIn(battle, 'foe');
    foe.creature = { ...foe.creature, legendary: foe.creature.legendary!.filter(({ name }) => name === 'Detect') };
    if (hidden) fighterIn(battle, 'a').hidden = 25;
    return { battle, foe };
  };

  it('finds who hid from it, and is done for nobody else', () => {
    const { battle, foe } = lurked(true);
    expect(used(takeLegendary(battle, foe, rolls([20, 20])))).toEqual(['Detect']);
    expect(fighterIn(battle, 'a').hidden).toBeUndefined();
    const none = lurked(false);
    expect(takeLegendary(none.battle, none.foe, rolls())).toEqual([]);
  });
});

describe('a fright that whoever brought it keeps up by being there', () => {
  /** How the two frightened by a quasit save at the end of a turn, by the lower and by the higher of two dice. */
  const shakes = (change: (one: Met) => void, ...dice: Parameters<typeof rolls>): boolean => {
    const one = met('5.1', 'quasit');
    does(one, 'Scare', ONE);
    expect(hasCondition(one.a, 'frightened')).toBe(true);
    change(one);
    endTurn(one.battle, one.a, rolls(...dice));
    return !hasCondition(one.a, 'frightened');
  };
  const walls = ({ battle }: Met): void => {
    battle.ground = openGround(COLS, COLS);
    battle.ground.cells.fill(GROUND.solid | GROUND.opaque);
    for (const cell of [at(8, 5), at(6, 5)]) battle.ground.cells[cell] = 0;
  };

  it('is saved against with disadvantage in sight of it, and plainly out of it', () => {
    expect(shakes(() => {}, [20, 20], [2, 20])).toBe(false);
    expect(shakes(() => {}, [20, 20], [19, 20])).toBe(true);
    const away = (one: Met): void => {
      walls(one);
      one.a.at = at(6, 5);
    };
    expect(shakes(away, [20, 20], [2, 20])).toBe(true);
  });
});

describe('what a vampire strikes with at the end of the turn of another', () => {
  it('is its fist, by which it may take hold as well', () => {
    const one = met('5.1', 'vampire', { ac: 1 });
    const use = useOf(one, 'Unarmed Strike', 'legendary')!;
    expect(use.action).toMatchObject({ steps: [{ times: 1, of: ['Unarmed Strike', 'Unarmed Strike (Grapple)'] }] });
    const { battle, foe } = one;
    foe.creature = { ...foe.creature, legendary: [use.action] };
    const beats = takeLegendary(battle, foe, rolls(HIT));
    expect(blowsOf(beats, 'Unarmed Strike') + blowsOf(beats, 'Unarmed Strike (Grapple)')).toBe(1);
    expect(dealtTo(beats, 'a').bludgeoning !== undefined || hasCondition(one.a, 'grappled')).toBe(true);
  });
});
