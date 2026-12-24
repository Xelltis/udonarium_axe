import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { feetLeft, isProofAgainst } from '@axe/domain/rules5e/conditions';
import { feetToGo, waysOff } from '@axe/domain/rules5e/going';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import type { AttackAction, Going, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const HARDY = { hp: 500 };

type Placed = Parameters<typeof battleOf>[0][number];

/** A monster of the books at the left of the ground, with whoever else is there. */
function out(edition: RulesEdition, monster: string, others: Placed[], ground?: BattleGround): Battle {
  const battle = battleOf([['foe', rulesShelf(edition).monster(monster), 2, 5], ...others], {
    edition,
    ...(ground ? { ground } : {}),
  });
  battle.turn = 'foe';
  return battle;
}

/** The ground with every cell of it under so many feet of water. */
function sea(deep: number): BattleGround {
  const ground = openGround(COLS, COLS);
  return { ...ground, waters: new Map([...ground.cells.keys()].map((cell) => [cell, deep])) };
}

/** What a monster of a name does of its own, whichever of its turn that is part of. */
function deed({ creature }: Fighter, name: string): SmallAction {
  const all = [creature.actions, creature.bonus, creature.legendary].flatMap((some) => some ?? []);
  return all.find((one): one is SmallAction => one.name === name && one.kind !== 'attack')!;
}
const goingOf = (fighter: Fighter, name: string): Going => deed(fighter, name).goes!;

function doing(battle: Battle, name: string, aim: { at?: number; targets?: string[] }): Beat[] {
  const foe = fighterIn(battle, 'foe');
  const ways = ['bonus', 'action', 'legendary'] as const;
  const use = ways.flatMap((way) => usesOf(battle, foe, way)).find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, foe, use, aim, rolls());
}

const usesNamed = (beats: readonly Beat[] | null, name: string): Beat[] =>
  (beats ?? []).filter((beat) => beat.is === 'use' && beat.name === name);
const strikesBack = (beats: readonly Beat[]): number =>
  beats.filter((beat) => beat.is === 'use' && beat.as === 'reaction').length;

describe('moving straight toward an enemy', () => {
  it('goes no farther than half the speed of a troll, and nowhere but on the line to one it sees', () => {
    const battle = out('5.2.1', 'troll', [['a', dummy(HARDY), 12, 5]]);
    const troll = fighterIn(battle, 'foe');
    const ways = waysOff(battle, troll, goingOf(troll, 'Charge'));
    expect([...ways.keys()].map((cell) => [cell % COLS, Math.floor(cell / COLS)])).toEqual([
      [3, 5],
      [4, 5],
      [5, 5],
    ]);
    fighterIn(battle, 'a').effects.push({ name: 'x', from: 'a', condition: 'invisible' });
    expect(waysOff(battle, troll, goingOf(troll, 'Charge')).size).toBe(0);
  });

  it('stops at whatever is in the way, and beside the enemy', () => {
    const shut = openGround(COLS, COLS);
    for (let row = 0; row < COLS; row++) shut.cells[at(5, row)] = GROUND.solid | (row === 5 ? 0 : GROUND.opaque);
    const walled = out('5.2.1', 'weretiger', [['a', dummy(HARDY), 12, 5]], shut);
    const ways = waysOff(walled, fighterIn(walled, 'foe'), { toward: 'seen' });
    expect([...ways.keys()]).toEqual([at(3, 5), at(4, 5)]);
    const near = out('5.2.1', 'troll', [['a', dummy(HARDY), 5, 5]]);
    expect([...waysOff(near, fighterIn(near, 'foe'), goingOf(fighterIn(near, 'foe'), 'Charge')).keys()]).toEqual([
      at(3, 5),
    ]);
  });

  it('takes a xorn toward one it does not see but feels through the ground, and to none it does neither with', () => {
    const toward = (far: number): number => {
      const battle = out('5.2.1', 'xorn', [['a', dummy(HARDY), 2 + far, 5]]);
      fighterIn(battle, 'a').effects.push({ name: 'x', from: 'a', condition: 'invisible' });
      return waysOff(battle, fighterIn(battle, 'foe'), goingOf(fighterIn(battle, 'foe'), 'Charge')).size;
    };
    expect([toward(10) > 0, toward(14)]).toEqual([true, 0]);
  });

  it('takes a xorn toward one behind a wall that it feels, as far as the wall, and no troll that could feel it so', () => {
    const behind = (monster: string, name: string): number[] => {
      const ground = openGround(COLS, COLS);
      for (let row = 0; row < COLS; row++) ground.cells[at(7, row)] = GROUND.solid | GROUND.opaque;
      const battle = out('5.2.1', monster, [['a', dummy(HARDY), 9, 5]], ground);
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, senses: { ...foe.creature.senses, tremorsense: 60 } };
      return [...waysOff(battle, foe, goingOf(foe, name)).keys()];
    };
    expect([behind('xorn', 'Charge').length > 0, behind('troll', 'Charge')]).toEqual([true, []]);
  });

  it('takes a sahuagin by the speed it swims at, and only as far as there is water', () => {
    const wet = out('5.2.1', 'sahuagin-warrior', [['a', dummy(HARDY), 14, 5]], sea(5));
    const one = fighterIn(wet, 'foe');
    expect(feetToGo(wet, one, goingOf(one, 'Aquatic Charge'))).toBe(40);
    expect(Math.max(...waysOff(wet, one, goingOf(one, 'Aquatic Charge')).keys())).toBe(at(10, 5));
    const ground = openGround(COLS, COLS);
    const pool = { ...ground, waters: new Map([2, 3, 4].map((col) => [at(col, 5), 5])) };
    const shallow = out('5.2.1', 'sahuagin-warrior', [['a', dummy(HARDY), 14, 5]], pool);
    expect([...waysOff(shallow, fighterIn(shallow, 'foe'), goingOf(one, 'Aquatic Charge')).keys()]).toEqual([
      at(3, 5),
      at(4, 5),
    ]);
    const bank = { ...ground, waters: new Map([3, 4, 5].map((col) => [at(col, 5), 5])) };
    const ashore = out('5.2.1', 'sahuagin-warrior', [['a', dummy(HARDY), 14, 5]], bank);
    expect(waysOff(ashore, fighterIn(ashore, 'foe'), goingOf(one, 'Aquatic Charge')).size).toBe(0);
    const dry = out('5.2.1', 'sahuagin-warrior', [['a', dummy(HARDY), 14, 5]]);
    expect(waysOff(dry, fighterIn(dry, 'foe'), goingOf(one, 'Aquatic Charge')).size).toBe(0);
  });
});

describe('moving at once by something one does', () => {
  it('takes nothing of the moving of the turn, and is no way for one kept from moving', () => {
    const battle = out('5.2.1', 'troll', [['a', dummy(HARDY), 12, 5]]);
    const troll = fighterIn(battle, 'foe');
    const before = feetLeft(battle, troll);
    doing(battle, 'Charge', { at: at(5, 5) });
    expect([troll.at, feetLeft(battle, troll), troll.spent.bonus, troll.spent.action === true]).toEqual([
      at(5, 5),
      before,
      true,
      false,
    ]);
    troll.effects.push({ name: 'x', from: 'a', condition: 'restrained' });
    expect(feetToGo(battle, troll, goingOf(troll, 'Charge'))).toBe(0);
  });

  it('is struck at in passing by whoever it moves off from, but for what says it is not', () => {
    const passed = (edition: RulesEdition, monster: string, name: string): number => {
      const battle = out(edition, monster, [['a', dummy(HARDY), 1, 5]]);
      const beats = doing(battle, name, { at: at(4, 5) });
      expect(fighterIn(battle, 'foe').at, monster).toBe(at(4, 5));
      return strikesBack(beats);
    };
    expect(passed('5.1', 'tarrasque', 'Move')).toBe(1);
    expect([passed('5.1', 'vampire', 'Move'), passed('5.2.1', 'weretiger', 'Prowl')]).toEqual([0, 0]);
  });

  it('lets no more go by unhindered than the way it takes', () => {
    const battle = out('5.2.1', 'weretiger', [['a', dummy(HARDY), 1, 5]]);
    doing(battle, 'Prowl', { at: at(3, 5) });
    expect(fighterIn(battle, 'foe').spent.slipped).toBeFalsy();
  });

  it('takes a seahorse only where it is under water, by half its speed or by all of it', () => {
    const feet = (monster: string, deep: number): number => {
      const battle = out('5.2.1', monster, [['a', dummy(HARDY), 15, 5]], sea(deep));
      const one = fighterIn(battle, 'foe');
      const cells = [...waysOff(battle, one, goingOf(one, 'Bubble Dash')).keys()];
      return Math.max(0, ...cells.map((cell) => (cell % COLS) - 2)) * 5;
    };
    expect([feet('seahorse', 5), feet('giant-seahorse', 10), feet('giant-seahorse', 5)]).toEqual([20, 20, 0]);
  });

  it('has a weretiger hide at the end of its prowl where nobody sees it, and else not', () => {
    const ground = openGround(COLS, COLS);
    for (const row of [4, 5, 6]) ground.cells[at(5, row)] = GROUND.solid | GROUND.opaque;
    const battle = out('5.2.1', 'weretiger', [['a', dummy(HARDY), 1, 5]], ground);
    const beats = doing(battle, 'Prowl', { at: at(6, 5) });
    expect(beats.some((beat) => beat.is === 'hide')).toBe(true);
    const open = out('5.2.1', 'weretiger', [['a', dummy(HARDY), 1, 5]]);
    expect(doing(open, 'Prowl', { at: at(6, 5) }).some((beat) => beat.is === 'hide')).toBe(false);
  });

  it('has a mummy lord be a whirl of sand on its way and no longer, that nothing harms or holds', () => {
    const burning = { ...dummy().actions![0], bonus: 30, hit: { damage: [{ dice: '2d6', type: 'fire' }] } };
    const battle = out('5.1', 'mummy-lord', [['a', dummy({ ...HARDY, actions: [burning as AttackAction] }), 1, 5]]);
    const foe = fighterIn(battle, 'foe');
    const going = goingOf(foe, 'Whirlwind of Sand');
    expect(feetToGo(battle, foe, going)).toBe(60);
    const beats = doing(battle, 'Whirlwind of Sand', { at: at(12, 5) });
    expect(strikesBack(beats)).toBe(1);
    expect([foe.at, foe.hp, foe.effects]).toEqual([at(12, 5), foe.maxHp, []]);
    foe.effects.push({ name: 'x', from: 'foe', boon: going.during });
    const held = ['grappled', 'petrified', 'prone', 'restrained', 'stunned'] as const;
    expect(held.every((one) => isProofAgainst(battle, foe, one, 'a'))).toBe(true);
    expect(isProofAgainst(battle, foe, 'blinded', 'a')).toBe(false);
    expect(going.during!.immune).toHaveLength(13);
    const caught = out('5.1', 'mummy-lord', [['a', dummy(HARDY), 1, 5]]);
    const lord = fighterIn(caught, 'foe');
    lord.effects.push({ name: 'x', from: 'a', condition: 'grappled' }, { name: 'y', from: 'a', condition: 'blinded' });
    doing(caught, 'Whirlwind of Sand', { at: at(12, 5) });
    expect([lord.at, lord.effects.map(({ name }) => name)]).toEqual([at(12, 5), ['y']]);
    lord.effects.push({ name: 'x', from: 'a', condition: 'grappled' });
    expect([feetToGo(caught, lord, going), feetToGo(caught, lord, { feet: 60 })]).toEqual([60, 0]);
  });
});

describe('what a hand is asked for it', () => {
  it('is a place, one of those it may go to', () => {
    const battle = out('5.2.1', 'troll', [['a', dummy(HARDY), 12, 5]]);
    const troll = fighterIn(battle, 'foe');
    const use = handUsesOf(battle, troll).find(({ name }) => name === 'Charge')!;
    expect(use).toMatchObject({ as: 'bonus', asks: 'place', isReady: true });
    expect(cellsToPutAt(battle, troll, use.key)).toEqual([at(3, 5), at(4, 5), at(5, 5)]);
    expect(doByHand(battle, troll, { key: use.key, at: at(3, 6) }, rolls())).toBeNull();
    doByHand(battle, troll, { key: use.key, at: at(4, 5) }, rolls());
    expect(troll.at).toBe(at(4, 5));
  });
});

describe('teleporting at the end of the turn of another', () => {
  it('has a lich harm everybody within ten feet of where it was, and nobody where it comes', () => {
    const battle = out('5.2.1', 'lich', [
      ['a', dummy(HARDY), 3, 5],
      ['b', dummy(HARDY), 4, 5],
      ['c', dummy(HARDY), 5, 5],
      ['foe2', dummy(HARDY), 2, 7],
      ['d', dummy(HARDY), 12, 5],
    ]);
    const beats = doing(battle, 'Deathly Teleport', { at: at(11, 5) });
    expect(fighterIn(battle, 'foe').at).toBe(at(11, 5));
    expect(['a', 'b', 'c', 'foe2', 'd'].map((id) => dealtTo(beats, id).necrotic)).toEqual([
      12,
      12,
      undefined,
      12,
      undefined,
    ]);
    expect(beats.some((beat) => beat.is === 'save')).toBe(false);
  });

  it('is what a lich leaves those about it with, and what it comes at one far off by', () => {
    const beset = out('5.2.1', 'lich', [
      ['a', dummy(HARDY), 3, 5],
      ['b', dummy(HARDY), 2, 6],
    ]);
    const only = (battle: Battle, name: string): Beat[] => {
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, legendary: foe.creature.legendary!.filter((one) => one.name === name) };
      return takeLegendary(battle, foe, rolls());
    };
    const beats = only(beset, 'Deathly Teleport');
    expect(dealtTo(beats, 'a').necrotic).toBe(12);
    expect(fighterIn(beset, 'foe').at % COLS).toBeGreaterThan(8);
  });
});

describe('teleporting another', () => {
  const crowd = (): Battle => {
    const demon = { ...dummy(HARDY), type: 'fiend' as const, tags: ['demon'] };
    return out('5.2.1', 'balor', [
      ['foe2', demon, 5, 5],
      ['foe3', dummy(HARDY), 5, 6],
      ['foe4', demon, 9, 5],
      ['a', dummy(HARDY), 16, 5],
    ]);
  };
  const DEMON = 'Teleport (Demon)';

  it('is what a balor does to a willing demon within ten feet of it, as far as sixty feet to where it sees', () => {
    const battle = crowd();
    const foe = fighterIn(battle, 'foe');
    const use = handUsesOf(battle, foe).find(({ name }) => name === DEMON)!;
    expect(use).toMatchObject({ as: 'bonus', asks: 'ally', carries: { lifts: true } });
    const { cells } = carryChoiceOf(battle, foe, use, 'foe2')!;
    expect([cells.includes(at(15, 5)), cells.includes(at(17, 5)), cells.includes(at(18, 5))]).toEqual([
      true,
      true,
      false,
    ]);
    expect(cells.includes(at(16, 5))).toBe(false);
    expect(['foe3', 'foe4', 'a'].map((who) => carryChoiceOf(battle, foe, use, who)?.cells ?? [])).toEqual([[], [], []]);
    doing(battle, DEMON, { targets: ['foe2'], at: at(15, 5) });
    expect([fighterIn(battle, 'foe2').at, foe.at, foe.spent.bonus]).toEqual([at(15, 5), at(2, 5), true]);
  });

  it('has one that gets to nobody put beside an enemy, when a balor sees to itself', () => {
    const battle = crowd();
    const foe = fighterIn(battle, 'foe');
    foe.creature = {
      ...foe.creature,
      bonus: foe.creature.bonus!.filter(({ name }) => name === DEMON),
      actions: [],
      speed: { walk: 0 },
    };
    const beats: Beat[] = [];
    for (let step = takeStep(battle, foe, rolls()); step && beats.length < 40; step = takeStep(battle, foe, rolls()))
      beats.push(...step);
    expect(usesNamed(beats, DEMON)).toEqual([expect.objectContaining({ targets: ['foe2'] })]);
    const demon = fighterIn(battle, 'foe2');
    expect(Math.abs((demon.at % COLS) - 16)).toBeLessThanOrEqual(1);
  });
});

describe('going at an enemy of its own accord', () => {
  /** One turn of the monster seeing to itself. */
  const turnOf = (battle: Battle): Beat[] => {
    const foe = fighterIn(battle, 'foe');
    const beats: Beat[] = [];
    for (let steps = 0; steps < 20; steps++) {
      const step = takeStep(battle, foe, rolls());
      if (!step) break;
      beats.push(...step);
    }
    return beats;
  };

  it('has a troll charge once its own moving is not enough, and strike with what is left', () => {
    const battle = out('5.2.1', 'troll', [['a', dummy({ ...HARDY, ac: 1 }), 12, 5]]);
    const beats = turnOf(battle);
    expect(usesNamed(beats, 'Charge')).toHaveLength(1);
    expect(dealtTo(beats, 'a')).not.toEqual({});
  });

  it('has none go where it stands beside one already', () => {
    const battle = out('5.2.1', 'troll', [['a', dummy({ ...HARDY, ac: 1 }), 4, 5]]);
    expect(usesNamed(turnOf(battle), 'Charge')).toHaveLength(0);
  });

  it('has a tarrasque come nearer out of its turn, where nobody is beside it', () => {
    const move = (col: number): number => {
      const battle = out('5.1', 'tarrasque', [['a', dummy(HARDY), col, 5]]);
      const foe = fighterIn(battle, 'foe');
      foe.creature = { ...foe.creature, legendary: foe.creature.legendary!.filter(({ name }) => name === 'Move') };
      takeLegendary(battle, foe, rolls());
      return (foe.at % COLS) - 2;
    };
    expect([move(16), move(6)]).toEqual([4, 0]);
  });
});

describe('what a dragon does with its wings', () => {
  it('has it fly by half that speed once it has beaten them, as far as an enemy, and not from one beside it', () => {
    const beats = (col: number, row = 5): number => {
      const battle = out('5.1', 'adult-red-dragon', [['a', dummy(HARDY), col, row]]);
      const foe = fighterIn(battle, 'foe');
      const wings = foe.creature.legendary!.filter(({ name }) => name === 'Wing Attack');
      foe.creature = { ...foe.creature, legendary: wings };
      expect(usesNamed(takeLegendary(battle, foe, rolls()), 'Wing Attack')).toHaveLength(1);
      return (foe.at % COLS) - 2;
    };
    expect([beats(6), beats(5)]).toEqual([1, 0]);
    const far = out('5.1', 'adult-red-dragon', []);
    expect(feetToGo(far, fighterIn(far, 'foe'), { move: 0.5, by: 'fly' })).toBe(40);
  });
});
