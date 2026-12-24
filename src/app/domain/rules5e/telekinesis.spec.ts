import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { contestOf, type SpellCast } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, handReach, prospectsOf } from '@axe/domain/rules5e/hand';
import { highestFlungTo, mayBeFlungTo } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

/** One who casts telekinesis by wisdom, adding the modifier given. */
function caster(edition: RulesEdition, plus = 0): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: [{ spell: 'telekinesis', slot: 5 }],
    slots: { 5: 4 },
  };
  return dummy({ hp: 200, scores: [10, 10, 10, 10, 10 + plus * 2, 10], actions: [...dummy().actions!, spells] });
}

/** A caster beside a foe, and another foe further off, by an edition. */
function fight(edition: RulesEdition = '5.2.1', foe: Partial<Creature> = {}, plus = 0) {
  const battle = battleOf(
    [
      ['me', caster(edition, plus), 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['foe2', dummy({ hp: 200 }), 9, 9],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe'), other: fighterIn(battle, 'foe2') };
}

/** Grips one with the spell, putting it where it is told, with the dice given. */
function grip(
  battle: Battle,
  me: Fighter,
  who: string,
  put: { at?: number; up?: number },
  ...faces: [number, number][]
) {
  me.spent = { feet: 0, dashed: 0, walks: 0 };
  return doByHand(battle, me, { key: 'action/spell/telekinesis/5/creature', targets: [who], ...put }, rolls(...faces));
}

/** Grips one again with the spell the caster keeps up, as a later turn's action. */
function gripAgain(
  battle: Battle,
  me: Fighter,
  who: string,
  put: { at?: number; up?: number },
  ...faces: [number, number][]
) {
  me.spent = { feet: 0, dashed: 0, walks: 0 };
  return doByHand(battle, me, { key: 'action/standing/telekinesis/creature', targets: [who], ...put }, rolls(...faces));
}

const AGAINST = { name: 'telekinesis', by: 'me', spell: true, contest: 3 };

const seen = (beats: readonly Beat[] | null) =>
  (beats ?? []).filter(({ is }) => is === 'fall' || is === 'rise' || is === 'walk');

describe('telekinesis gripping a creature', () => {
  it('moves one that fails its save where it is put, up off the ground too, and holds it there restrained', () => {
    const { battle, me, foe } = fight();
    const beats = grip(battle, me, 'foe', { at: foe.at + 2, up: 20 }, [1, 20]);
    expect(seen(beats)).toEqual([
      { is: 'walk', who: 'foe', way: [106, 108], feet: 0, how: 'pushed' },
      { is: 'rise', who: 'foe', up: 20 },
    ]);
    expect([foe.at, foe.up, hasCondition(foe, 'restrained')]).toEqual([108, 20, true]);
    const flat = fight();
    expect(seen(grip(flat.battle, flat.me, 'foe', { at: flat.foe.at + 1 }, [1, 20]))).toEqual([
      { is: 'walk', who: 'foe', way: [106, 107], feet: 0, how: 'pushed' },
    ]);
  });

  it('leaves where it is one that makes its save', () => {
    const { battle, me, foe } = fight();
    grip(battle, me, 'foe', { at: foe.at, up: 30 }, [20, 20]);
    expect([foe.at, foe.up, hasCondition(foe, 'restrained')]).toEqual([106, undefined, false]);
  });

  it('holds one where it stands where it is put nowhere it may go', () => {
    const { battle, me, foe } = fight();
    grip(battle, me, 'foe', { at: foe.at, up: 35 }, [1, 20]);
    expect([foe.at, foe.up, hasCondition(foe, 'restrained')]).toEqual([106, undefined, true]);
    const far = fight();
    far.foe.at = 114;
    grip(far.battle, far.me, 'foe', { at: 119 }, [1, 20]);
    expect([far.foe.at, hasCondition(far.foe, 'restrained')]).toEqual([114, true]);
  });

  it('lets one it held up fall as the next turn of its caster ends', () => {
    const { battle, me, foe } = fight();
    expect(seen(grip(battle, me, 'foe', { at: foe.at, up: 30 }, [1, 20]))).toEqual([
      { is: 'rise', who: 'foe', up: 30 },
    ]);
    expect(seen(endTurn(battle, me, rolls()))).toEqual([]);
    battle.round++;
    const beats = endTurn(battle, me, rolls([2, 6], [3, 6], [4, 6]));
    expect(seen(beats)).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    expect([dealtTo(beats, 'foe'), hasCondition(foe, 'restrained'), hasCondition(foe, 'prone')]).toEqual([
      { bludgeoning: 9 },
      false,
      true,
    ]);
  });

  it('holds it on where gripped again and it fails, and lets it fall that turn where it holds out', () => {
    const { battle, me, foe } = fight();
    grip(battle, me, 'foe', { at: foe.at, up: 30 }, [1, 20]);
    endTurn(battle, me, rolls());
    battle.round++;
    gripAgain(battle, me, 'foe', { at: foe.at, up: 20 }, [1, 20]);
    expect(foe.effects.filter(({ holdsUp }) => holdsUp)).toHaveLength(1);
    expect([seen(endTurn(battle, me, rolls())), foe.up]).toEqual([[], 20]);
    battle.round++;
    gripAgain(battle, me, 'foe', {}, [20, 20]);
    expect(seen(endTurn(battle, me, rolls()))).toEqual([{ is: 'fall', who: 'foe', feet: 20 }]);
  });

  it('lets go of the one it held as it is turned on another, which falls', () => {
    const { battle, me, foe, other } = fight();
    grip(battle, me, 'foe', { at: foe.at, up: 30 }, [1, 20]);
    endTurn(battle, me, rolls());
    battle.round++;
    const beats = gripAgain(battle, me, 'foe2', { at: other.at }, [1, 20]);
    expect(seen(beats).filter(({ is }) => is === 'fall')).toEqual([{ is: 'fall', who: 'foe', feet: 30 }]);
    expect([hasCondition(foe, 'restrained'), hasCondition(other, 'restrained')]).toEqual([false, true]);
  });

  it('leaves alone what another caster holds with the spell', () => {
    const battle = battleOf([
      ['me', caster('5.2.1'), 5, 5],
      ['you', caster('5.2.1'), 5, 7],
      ['foe', dummy({ hp: 200 }), 6, 5],
      ['foe2', dummy({ hp: 200 }), 9, 9],
    ]);
    const [me, you, foe] = ['me', 'you', 'foe'].map((id) => fighterIn(battle, id));
    grip(battle, me, 'foe', { at: foe.at, up: 30 }, [1, 20]);
    battle.turn = 'you';
    grip(battle, you, 'foe', {}, [1, 20]);
    const holders = () => foe.effects.filter(({ holdsUp }) => holdsUp).map(({ from }) => from);
    expect(holders()).toEqual(['me', 'you']);
    battle.round++;
    gripAgain(battle, you, 'foe2', {}, [1, 20]);
    expect([holders(), foe.up]).toEqual([['me'], 30]);
  });

  it('frees whoever one it lifts away was grappling', () => {
    const { battle, me, foe } = fight();
    me.effects.push({ name: 'Grab', from: 'foe', condition: 'grappled' });
    grip(battle, me, 'foe', { at: foe.at, up: 30 }, [1, 20]);
    expect(hasCondition(me, 'grappled')).toBe(false);
  });

  it('lets go as its caster stops keeping it up', () => {
    const { battle, me, foe } = fight();
    grip(battle, me, 'foe', { at: foe.at, up: 30 }, [1, 20]);
    stopHolding(battle, me);
    expect(foe.effects).toEqual([]);
  });

  it('is offered again both ways on later turns, at no slot', () => {
    const { battle, me, foe } = fight();
    grip(battle, me, 'foe', { at: foe.at }, [1, 20]);
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    const again = usesOf(battle, me, 'action').filter((use) => use.standing);
    expect(again.map((use) => [use.cast?.way, use.cast?.slot, use.cast?.spell.fail?.flung !== undefined])).toEqual([
      ['creature', undefined, true],
      ['object', undefined, false],
    ]);
  });
});

describe('where telekinesis may put one', () => {
  it.each([
    ['straight up thirty feet', 0, 30, true],
    ['up further than thirty feet', 0, 35, false],
    ['thirty feet across', 6, 0, true],
    ['further across', 7, 0, false],
  ] as const)('puts one %s: %s', (_, across, up, may) => {
    const { battle, me, foe } = fight();
    expect(mayBeFlungTo(battle, me, foe, 30, 60, { at: foe.at + across, up })).toBe(may);
  });

  it('puts one no further from its caster than the spell reaches', () => {
    const { battle, me, foe } = fight();
    expect(mayBeFlungTo(battle, me, foe, 30, 5, { at: foe.at, up: 10 })).toBe(false);
  });

  it('puts one on no one else, on nothing solid, and only where a line runs to', () => {
    const { battle, me, foe } = fight();
    const put = (at: number) => mayBeFlungTo(battle, me, foe, 30, 60, { at });
    expect(put(me.at)).toBe(false);
    battle.ground.cells[foe.at + 1] |= GROUND.solid | GROUND.barred;
    battle.ground.cells[foe.at - 19] |= GROUND.door;
    const puts = [put(foe.at + 1), put(foe.at + 2), put(foe.at - 18), put(foe.at + 40)];
    expect([...puts, put(foe.at - 20)]).toEqual([false, false, false, true, true]);
  });

  it('puts one over an open pit, for it to fall down that once nothing holds it up', () => {
    const { battle, me, foe } = fight();
    const [cell] = [foe.at + 2];
    const snares: Snare[] = [{ id: 'pit', kind: 'pit', cells: [cell], tier: 0, sprung: 1, known: true }];
    battle.snares = snares;
    battle.ground = groundAfter(battle.ground, snares);
    expect(grip(battle, me, 'foe', { at: cell, up: 10 }, [1, 20])).not.toBeNull();
    expect([foe.at, foe.up]).toEqual([cell, 10]);
    stopHolding(battle, me);
    settleStanding(battle, rolls());
    expect(foe.up).toBe(-10);
  });

  it('lifts one as high over a cell as the spell may put them, counting from how high they already are', () => {
    const { battle, me, foe } = fight();
    const highest = (at: number, range = 60) => highestFlungTo(battle, me, foe, 30, range, at);
    const low = [highest(foe.at), highest(foe.at + 6), highest(foe.at + 7), highest(foe.at, 5)];
    foe.up = 10;
    expect([...low, highest(foe.at)]).toEqual([30, 30, 0, 5, 40]);
  });

  it('puts one only where all of its space is on the board', () => {
    const { battle, me, foe } = fight('5.2.1', { size: 'large' });
    foe.at = 117;
    expect([118, 119].map((at) => mayBeFlungTo(battle, me, foe, 30, 1000, { at }))).toEqual([true, false]);
  });
});

describe('telekinesis by the older rules', () => {
  it('asks a contest of the check of the caster against a strength check, which the creature wins on a tie', () => {
    const tie = fight('5.1', {}, 2);
    const held = grip(tie.battle, tie.me, 'foe', { at: tie.foe.at }, [10, 20], [12, 20]) ?? [];
    expect(held.find((beat) => beat.is === 'save')).toEqual({
      is: 'save',
      who: 'foe',
      name: 'telekinesis',
      ability: 'str',
      dc: 12,
      roll: { faces: [12], mode: 'plain', bonus: 0, total: 12 },
      made: true,
      check: true,
      contest: { by: 'me', roll: { faces: [10], mode: 'plain', bonus: 2, total: 12 } },
    });
    expect(hasCondition(tie.foe, 'restrained')).toBe(false);
    const lost = fight('5.1', {}, 2);
    grip(lost.battle, lost.me, 'foe', { at: lost.foe.at }, [10, 20], [11, 20]);
    expect(hasCondition(lost.foe, 'restrained')).toBe(true);
  });

  it('gives nothing that helps a save to the creature', () => {
    const legend = {
      traits: [
        { name: 'Legendary Resistance', text: '', does: 'legendaryResistance' as const, perDay: 3 },
        { name: 'Magic Resistance', text: '', does: 'magicResistance' as const },
      ],
    };
    const { battle, me, foe } = fight('5.1', legend);
    const beats = grip(battle, me, 'foe', { at: foe.at }, [15, 20], [3, 20]) ?? [];
    expect(beats.find((beat) => beat.is === 'save')).toMatchObject({ made: false, roll: { mode: 'plain' } });
    expect(hasCondition(foe, 'restrained')).toBe(true);
  });

  it('rolls a 1 again on either side that is lucky, and tells by how much the creature lost', () => {
    const lucky: Partial<Creature> = { traits: [{ name: 'Lucky', text: '', does: 'luck' }] };
    const contest = (mine: Partial<Creature>, theirs: Partial<Creature>, ...faces: [number, number][]) => {
      const battle = battleOf(
        [
          ['me', { ...caster('5.1', 3), ...mine }, 5, 5],
          ['foe', dummy({ hp: 200, scores: [14, 10, 10, 10, 10, 10], ...theirs }), 6, 5],
        ],
        { edition: '5.1' }
      );
      const { made, by } = rollSave(battle, fighterIn(battle, 'foe'), 'str', 13, AGAINST, rolls(...faces));
      return [made, by];
    };
    expect(contest(lucky, {}, [1, 20], [15, 20], [4, 20])).toEqual([false, 12]);
    expect(contest({}, lucky, [3, 20], [1, 20], [5, 20])).toEqual([true, -1]);
  });

  it('reckons the chance a creature holds out from the faces of both checks, either at a disadvantage if poisoned', () => {
    const { battle, me, foe } = fight('5.1', { scores: [14, 10, 10, 10, 10, 10] }, 3);
    const chance = () => chanceToSave(battle, foe, 'str', 13, AGAINST);
    const odds = [chance()];
    me.effects.push({ name: 'venom', from: 'foe2', condition: 'poisoned' });
    odds.push(chance());
    me.effects = [];
    foe.effects.push({ name: 'venom', from: 'foe2', condition: 'poisoned' });
    odds.push(chance());
    expect(odds.map((one) => Math.round(one * 800))).toEqual([380, 513, 247]);
    expect(contestOf({ spell: battle.spellOf('telekinesis')!, plus: 3 } as SpellCast)).toEqual({ contest: 3 });
  });

  it('rolls the check of the caster before that of the creature, either at a disadvantage if poisoned', () => {
    const { battle, me, foe } = fight('5.1', { scores: [14, 10, 10, 10, 10, 10] }, 3);
    const made = (...faces: [number, number][]) => rollSave(battle, foe, 'str', 13, AGAINST, rolls(...faces)).made;
    const plain = [made([3, 20], [4, 20]), made([3, 20], [3, 20])];
    me.effects.push({ name: 'venom', from: 'foe2', condition: 'poisoned' });
    const weak = made([15, 20], [3, 20], [4, 20]);
    me.effects = [];
    foe.effects.push({ name: 'venom', from: 'foe2', condition: 'poisoned' });
    expect([...plain, weak, made([3, 20], [15, 20], [3, 20])]).toEqual([true, false, true, false]);
  });
  it('foresees the chance a creature loses the contest, as the spell is cast and as it comes again', () => {
    const { battle, me, foe } = fight('5.1', {}, 3);
    const fails = 1 - chanceToSave(battle, foe, 'str', 13, { name: 'telekinesis', by: 'me', spell: true, contest: 3 });
    const chanceOf = (key: string) =>
      prospectsOf(battle, me, key, handReach(battle, me)).find(({ who }) => who === 'foe')?.chance;
    expect(chanceOf('action/spell/telekinesis/5/creature')).toBeCloseTo(fails, 10);
    grip(battle, me, 'foe', { at: foe.at }, [20, 20], [1, 20]);
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(chanceOf('action/standing/telekinesis/creature')).toBeCloseTo(fails, 10);
    expect(fails).toBeGreaterThan(0.5);
  });
});

describe('who telekinesis is turned on by those who fight', () => {
  it('lifts a foe that cannot fly as high as it may straight over where it stands', () => {
    const { battle, me, foe } = fight();
    const use = usesOf(battle, me, 'action').find(
      (one) => one.cast?.spell.id === 'telekinesis' && one.cast.way === 'creature'
    );
    expect(bestAim(battle, me, use!, temperOf(me)).aim).toMatchObject({ targets: ['foe'], at: 106, up: 30 });
    foe.up = 20;
    expect(bestAim(battle, me, use!, temperOf(me)).aim).toMatchObject({ targets: ['foe'], at: 106, up: 50 });
  });

  it('reckons by the older rules on the contest, which the caster wins the more often the more it adds', () => {
    const worth = (plus: number) => {
      const { battle, me } = fight('5.1', {}, plus);
      const use = usesOf(battle, me, 'action').find(
        (one) => one.cast?.spell.id === 'telekinesis' && one.cast.way === 'creature'
      );
      return bestAim(battle, me, use!, temperOf(me)).worth;
    };
    expect(worth(5)).toBeGreaterThan(worth(0));
  });

  it('would rather grip a foe it may let fall than one that flies', () => {
    const { battle, me, foe, other } = fight('5.2.1', { speed: { walk: 30, fly: 30 } });
    other.at = foe.at + 20;
    const use = usesOf(battle, me, 'action').find(
      (one) => one.cast?.spell.id === 'telekinesis' && one.cast.way === 'creature'
    );
    expect(bestAim(battle, me, use!, temperOf(me)).aim.targets).toEqual(['foe2']);
  });

  it('leaves a foe that flies where it is', () => {
    const { battle, me } = fight('5.2.1', { speed: { walk: 30, fly: 30 } });
    battle.fighters = battle.fighters.filter((one) => one.id !== 'foe2');
    const use = usesOf(battle, me, 'action').find(
      (one) => one.cast?.spell.id === 'telekinesis' && one.cast.way === 'creature'
    );
    const { aim } = bestAim(battle, me, use!, temperOf(me));
    expect([aim.targets, aim.at, aim.up]).toEqual([['foe'], undefined, undefined]);
  });

  it('grips again with the spell it keeps up, though it keeps that up', () => {
    const { battle, me, foe } = fight();
    grip(battle, me, 'foe', { at: foe.at }, [1, 20]);
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    const again = usesOf(battle, me, 'action').find((use) => use.standing && use.cast?.way === 'creature');
    expect(bestAim(battle, me, again!, temperOf(me)).worth).toBeGreaterThan(0);
  });
});
