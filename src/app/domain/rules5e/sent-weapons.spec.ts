import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { isCowed } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt, doByHand, handUsesOf, takenBy } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sendingOut } from '@axe/domain/rules5e/sent-weapons';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor } from '@axe/domain/rules5e/walking';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, HIT as MET_HIT, met, ONE, under } from '@axe/testing/rules5e-met';

const COLS = 40;
const at = (col: number, row: number): number => row * COLS + col;
const HIT = [15, 20] as const;
const SLOTS: Readonly<Record<string, number>> = { 'spiritual-weapon': 2, 'arcane-sword': 7, 'conjure-fey': 6 };
const EACH: readonly (readonly [string, RulesEdition])[] = [
  ['spiritual-weapon', '5.1'],
  ['spiritual-weapon', '5.2.1'],
  ['arcane-sword', '5.1'],
  ['arcane-sword', '5.2.1'],
  ['conjure-fey', '5.2.1'],
];
const DICE = Array.from({ length: 6 }, () => [2, 12] as const);

/** One with a spell that sends something out, a friend near it and two foes in a corner away from both. */
function fight(spell: string, edition: RulesEdition, over: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: SLOTS[spell] }, { hp: 80, ...over }), 5, 10],
      ['b', dummy({ hp: 80 }), 5, 13],
      ['foe', dummy({ hp: 90 }), 36, 18],
      ['foe2', dummy({ hp: 90 }), 38, 18],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
  battle.turn = 'a';
  return battle;
}

/** Going on with what its caster has out, or else its casting. */
function useOf(battle: Battle): Use {
  const caster = fighterIn(battle, 'a');
  const uses = [...usesOf(battle, caster, 'bonus'), ...usesOf(battle, caster, 'action')];
  return uses.find(({ standing }) => standing !== undefined) ?? uses.find(({ cast }) => cast !== undefined)!;
}

/** Has the caster do its spell, or go on with what that sent out, by a cell. */
function sends(battle: Battle, cell: number, draw: Draw = rolls(HIT, ...DICE), targets?: string[]): Beat[] {
  return perform(battle, fighterIn(battle, 'a'), useOf(battle), { at: cell, targets }, draw);
}

/** Has the next turn of the caster come, on which it may go on with what it sent out. */
function nextTurn(battle: Battle): void {
  battle.round += 1;
  fighterIn(battle, 'a').spent = freshTurn();
}

const attacked = (beats: readonly Beat[]): string[] =>
  beats.flatMap((one) => (one.is === 'attack' ? [one.target] : []));

const wallAt = (battle: Battle, col: number): void => {
  const cells = battle.ground.cells.slice();
  for (let row = 0; row < 20; row++) cells[at(col, row)] |= GROUND.solid | GROUND.opaque;
  battle.ground = { ...battle.ground, cells };
};

describe.each(EACH)('%s by %s', (spell, edition) => {
  it('is put in a space within range with nobody by it to strike, and stays there', () => {
    const battle = fight(spell, edition);
    const beats = sends(battle, at(12, 10));
    expect(attacked(beats)).toEqual([]);
    expect(battle.standing).toMatchObject([{ spell, at: at(12, 10) }]);
    expect(battle.standing[0].up).toBeUndefined();
  });

  it('strikes the one foe there is within 5 feet of the space it is put in, however far the caster is', () => {
    const battle = fight(spell, edition);
    fighterIn(battle, 'foe').at = at(14, 11);
    const foe = fighterIn(battle, 'foe');
    expect(attacked(sends(battle, at(13, 10)))).toEqual(['foe']);
    expect(foe.hp).toBeLessThan(90);
    const wide = fight(spell, edition);
    fighterIn(wide, 'foe').at = at(15, 11);
    expect(attacked(sends(wide, at(13, 10)))).toEqual([]);
  });

  it('asks which of several near it is struck, and may leave them all alone', () => {
    const make = (): Battle => {
      const battle = fight(spell, edition);
      fighterIn(battle, 'foe').at = at(14, 11);
      fighterIn(battle, 'foe2').at = at(14, 9);
      return battle;
    };
    const cast = (picks: string[]) =>
      askedThrough(make, (battle, draw) => sends(battle, at(13, 10), draw), rolls(HIT, ...DICE), picks);
    const one = cast(['foe2']);
    expect(one.asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
      ['strikes', ['foe', 'foe2']],
    ]);
    expect(attacked(one.done)).toEqual(['foe2']);
    const none = cast([PASS]);
    expect(attacked(none.done)).toEqual([]);
    expect(none.battle.standing).toMatchObject([{ spell, at: at(13, 10) }]);
  });

  it('goes on to another space as a bonus action, with nobody there to strike as well', () => {
    const battle = fight(spell, edition);
    sends(battle, at(12, 10));
    nextTurn(battle);
    const use = useOf(battle);
    expect(use).toMatchObject({ as: 'bonus', standing: { spell } });
    const beats = sends(battle, at(14, 10));
    expect(beats.filter(({ is }) => is === 'shift')).toEqual([{ is: 'shift', who: 'a', spell, feet: 10 }]);
    expect(attacked(beats)).toEqual([]);
    expect(battle.standing[0].at).toBe(at(14, 10));
  });

  it('strikes with cover counted from where it is and not from where the caster stands', () => {
    const attack = (cell: number): Beat | undefined => {
      const battle = fight(spell, edition);
      const cells = battle.ground.cells.slice();
      cells[at(14, 10)] |= GROUND.solid | GROUND.opaque;
      battle.ground = { ...battle.ground, cells };
      fighterIn(battle, 'foe').at = at(15, 11);
      return sends(battle, cell, rolls([11, 20], ...DICE), ['foe']).find(({ is }) => is === 'attack');
    };
    expect(attack(at(15, 12))).toMatchObject({ hit: true });
  });

  it('is put past no wall as it is cast, and beyond its range nowhere', () => {
    const battle = fight(spell, edition);
    const caster = fighterIn(battle, 'a');
    const { cast } = useOf(battle);
    const may = (col: number): boolean => sendingOut(battle, caster, cast!.spell).mayAt(at(col, 10));
    const range = (cast!.spell.range as number) / 5;
    expect([may(5 + range), may(6 + range)]).toEqual([true, false]);
    wallAt(battle, 10);
    expect([may(9), may(10), may(11)]).toEqual([true, false, false]);
  });

  it('is offered to a hand as something put in a space, that says whom it strikes there', () => {
    const battle = fight(spell, edition);
    const caster = fighterIn(battle, 'a');
    fighterIn(battle, 'foe').at = at(14, 11);
    fighterIn(battle, 'b').at = at(12, 11);
    const use = handUsesOf(battle, caster).find((one) => one.name === spell)!;
    expect(use).toMatchObject({ asks: 'place', isReady: true, whoever: true });
    const cells = cellsToPutAt(battle, caster, use.key);
    expect(cells).toContain(at(9, 4));
    expect(takenBy(battle, caster, use.key, at(13, 10))).toMatchObject({
      strikes: true,
      caught: [{ who: 'foe', isFriend: false }],
    });
    expect(takenBy(battle, caster, use.key, at(9, 4))).toMatchObject({ caught: [] });
    expect(attacked(doByHand(battle, caster, { key: use.key, at: at(9, 4) }, rolls())!)).toEqual([]);
  });

  it('may be turned on a friend where its caster says so', () => {
    const struck = (over: { whoever?: true }): string[] => {
      const battle = fight(spell, edition);
      const caster = fighterIn(battle, 'a');
      fighterIn(battle, 'b').at = at(12, 11);
      const { key } = handUsesOf(battle, caster).find((one) => one.name === spell)!;
      return attacked(doByHand(battle, caster, { key, at: at(12, 10), ...over }, rolls(HIT, ...DICE))!);
    };
    expect([struck({}), struck({ whoever: true })]).toEqual([[], ['b']]);
  });

  it('is put by one who picks nothing itself beside a foe it strikes, and then nearer one it cannot come to', () => {
    const battle = fight(spell, edition);
    const caster = fighterIn(battle, 'a');
    fighterIn(battle, 'foe').at = at(14, 11);
    const first = bestAim(battle, caster, useOf(battle), temperOf(caster));
    expect(first.aim).toMatchObject({ targets: ['foe'] });
    expect(first.worth).toBeGreaterThan(0);
    sends(battle, first.aim.at!, rolls(HIT, ...DICE), first.aim.targets);
    expect(fighterIn(battle, 'foe').hp).toBeLessThan(90);
    Object.assign(fighterIn(battle, 'foe'), { dead: true, hp: 0 });
    nextTurn(battle);
    const next = bestAim(battle, caster, useOf(battle), temperOf(caster));
    expect(next.aim.targets).toBeUndefined();
    expect(next.aim.at! % COLS).toBeGreaterThan(battle.standing[0].at! % COLS);
  });
});

describe('where what was sent out goes on to', () => {
  const sentOut = (spell: string, edition: RulesEdition): Battle => {
    const battle = fight(spell, edition);
    sends(battle, at(12, 10));
    nextTurn(battle);
    return battle;
  };
  const mayGo = (battle: Battle, cell: number): boolean => {
    const { cast, standing } = useOf(battle);
    return sendingOut(battle, fighterIn(battle, 'a'), cast!.spell, standing).mayAt(cell);
  };

  it.each([
    ['spiritual-weapon', '5.1', 4],
    ['spiritual-weapon', '5.2.1', 4],
    ['arcane-sword', '5.1', 4],
    ['arcane-sword', '5.2.1', 6],
    ['conjure-fey', '5.2.1', 6],
  ] as const)('goes as far as its spell says, %s by %s', (spell, edition, cells) => {
    const battle = sentOut(spell, edition);
    expect([mayGo(battle, at(12 + cells, 10)), mayGo(battle, at(13 + cells, 10))]).toEqual([true, false]);
  });

  it.each([
    ['spiritual-weapon', '5.1', false],
    ['spiritual-weapon', '5.2.1', false],
    ['arcane-sword', '5.1', false],
    ['arcane-sword', '5.2.1', false],
    ['conjure-fey', '5.2.1', true],
  ] as const)('flies round a wall or teleports past it, %s by %s', (spell, edition, isPast) => {
    const battle = sentOut(spell, edition);
    const cells = battle.ground.cells.slice();
    for (let row = 0; row < 20; row++) cells[at(14, row)] |= GROUND.solid;
    battle.ground = { ...battle.ground, cells };
    expect([mayGo(battle, at(13, 10)), mayGo(battle, at(14, 10)), mayGo(battle, at(16, 10))]).toEqual([
      true,
      false,
      isPast,
    ]);
  });

  it.each([
    ['spiritual-weapon', '5.1', true],
    ['spiritual-weapon', '5.2.1', true],
    ['arcane-sword', '5.1', false],
    ['arcane-sword', '5.2.1', false],
    ['conjure-fey', '5.2.1', false],
  ] as const)('goes where its caster does not see only as its spell lets it, %s by %s', (spell, edition, isUnseen) => {
    const battle = sentOut(spell, edition);
    fighterIn(battle, 'a').effects.push({ name: 'blindness-deafness', from: '', condition: 'blinded' });
    expect(mayGo(battle, at(13, 10))).toBe(isUnseen);
  });

  it.each([
    ['spiritual-weapon', '5.1', true],
    ['spiritual-weapon', '5.2.1', true],
    ['arcane-sword', '5.1', true],
    ['arcane-sword', '5.2.1', true],
    ['conjure-fey', '5.2.1', false],
  ] as const)('comes into the space of a creature or into one nobody is in, %s by %s', (spell, edition, isShared) => {
    const battle = sentOut(spell, edition);
    fighterIn(battle, 'foe').at = at(14, 10);
    expect([mayGo(battle, at(14, 10)), mayGo(battle, at(13, 10))]).toEqual([isShared, true]);
  });

  it.each([
    ['spiritual-weapon', '5.1', true],
    ['spiritual-weapon', '5.2.1', false],
  ] as const)('strikes again on the turn it was cast by the older book alone, %s by %s', (spell, edition, isReady) => {
    const battle = fight(spell, edition);
    sends(battle, at(12, 10));
    const caster = fighterIn(battle, 'a');
    caster.spent.bonus = undefined;
    const isOffered = usesOf(battle, caster, 'bonus').some(({ standing }) => standing?.spell === spell);
    expect(isOffered).toBe(isReady);
  });

  it('may stay where it is only to strike somebody from there', () => {
    const battle = sentOut('spiritual-weapon', '5.2.1');
    expect(mayGo(battle, at(12, 10))).toBe(false);
    fighterIn(battle, 'foe').at = at(13, 10);
    expect(mayGo(battle, at(12, 10))).toBe(true);
  });

  it('strikes nobody that is inside of another creature, or on another plane than its caster', () => {
    for (const within of ['foe2', ETHEREAL]) {
      const battle = sentOut('spiritual-weapon', '5.2.1');
      Object.assign(fighterIn(battle, 'foe'), { at: at(14, 10), within });
      fighterIn(battle, 'foe2').at = at(14, 10);
      expect(attacked(sends(battle, at(14, 10)))).toEqual(['foe2']);
    }
  });

  it('rises to whom it strikes in the air, as far up as it goes', () => {
    const struck = (up: number): Battle => {
      const battle = sentOut('spiritual-weapon', '5.2.1');
      Object.assign(fighterIn(battle, 'foe'), { at: at(13, 10), up });
      sends(battle, at(13, 10), rolls(HIT, ...DICE), ['foe']);
      return battle;
    };
    expect(fighterIn(struck(20), 'foe').hp).toBeLessThan(90);
    expect(struck(20).standing[0].up).toBe(20);
    const { cast, standing } = useOf(sentOut('spiritual-weapon', '5.2.1'));
    expect([cast!.spell.stays?.speed, standing?.at]).toEqual([20, at(12, 10)]);
    const high = sentOut('spiritual-weapon', '5.2.1');
    Object.assign(fighterIn(high, 'foe'), { at: at(13, 10), up: 40 });
    const use = useOf(high);
    const { strikes } = sendingOut(high, fighterIn(high, 'a'), use.cast!.spell, use.standing);
    expect(strikes(at(13, 10))).toEqual([]);
  });
});

describe('the fear a spirit of the fey strikes into somebody', () => {
  /** A foe the spirit struck, on its own turn, with the spirit east of it and the caster far to the west. */
  function afraid(): { battle: Battle; foe: Fighter } {
    const battle = fight('conjure-fey', '5.2.1');
    const foe = fighterIn(battle, 'foe');
    foe.at = at(14, 10);
    sends(battle, at(15, 10), rolls(HIT, ...DICE));
    battle.turn = 'foe';
    foe.spent = freshTurn();
    return { battle, foe };
  }
  const reached = (battle: Battle, foe: Fighter): boolean[] =>
    [at(13, 10), at(14, 9), at(15, 10)].map((cell) => reachFor(battle, foe, 60).feet[cell] < Infinity);

  it('is of the spirit as much as of the caster, whom it may come no nearer to', () => {
    const { battle, foe } = afraid();
    expect(foe.effects).toMatchObject([{ name: 'conjure-fey', from: 'a', condition: 'frightened' }]);
    battle.standing[0].at = at(18, 10);
    expect(reached(battle, foe)).toEqual([false, true, false]);
    battle.standing[0].from = 'b';
    expect(reached(battle, foe)).toEqual([false, true, true]);
    battle.standing = [];
    expect(reached(battle, foe)).toEqual([false, true, true]);
  });

  it('weighs on it while it sees either of the two', () => {
    const { battle, foe } = afraid();
    wallAt(battle, 10);
    expect(isCowed(battle, foe)).toBe(true);
    battle.standing[0].at = at(8, 10);
    expect(isCowed(battle, foe)).toBe(false);
    fighterIn(battle, 'a').at = at(20, 10);
    expect(isCowed(battle, foe)).toBe(true);
  });

  it('ends as the next turn of the caster begins', () => {
    const { battle, foe } = afraid();
    endTurn(battle, foe, rolls());
    battle.turn = 'a';
    beginTurn(battle, fighterIn(battle, 'a'), rolls());
    expect(foe.effects).toEqual([]);
  });
});

describe('things a sword of force strikes', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'is asked about before it breaks the webs that hold a friend, by %s',
    (edition) => {
      const make = (): Battle => {
        const at = met(edition, 'giant-spider', {}, { friend: casterOf({ 'arcane-sword': 7 }) });
        does(at, 'Web', edition === '5.1' ? MET_HIT : ONE);
        Object.assign(at.foe, { at: 0 });
        at.battle.turn = 'friend';
        at.friend.spent = freshTurn();
        return at.battle;
      };
      const cast = (picks: string[]) =>
        askedThrough(
          make,
          (battle, draw) => {
            const friend = fighterIn(battle, 'friend');
            const use = usesOf(battle, friend, 'action').find((one) => one.cast?.spell.id === 'arcane-sword')!;
            return perform(battle, friend, use, { at: fighterIn(battle, 'a').at }, draw);
          },
          rolls(HIT, ...DICE),
          picks
        );
      const left = cast([PASS]);
      const id = tieIdOf('a', fighterIn(left.battle, 'a').effects[0]);
      expect(left.asked).toMatchObject([{ about: { is: 'strikes', name: 'arcane-sword' }, options: [{ id }] }]);
      expect(left.done.some(({ is }) => is === 'attack')).toBe(false);
      const struck = cast([id]);
      expect(struck.done).toContainEqual(expect.objectContaining({ is: 'struck', who: id, broken: true }));
      expect(under(fighterIn(struck.battle, 'a'))).toEqual([]);
    }
  );
});
