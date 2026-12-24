import { seeToAfter } from '@axe/domain/rules5e/aftermath';
import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { goneAlong, strollInto } from '@axe/domain/rules5e/lasting-areas';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const cell = (col: number, row: number) => row * COLS + col;
const SPELLS = {
  'fog-cloud': 1,
  bless: 1,
  'spike-growth': 2,
  silence: 2,
  'spirit-guardians': 3,
  cloudkill: 5,
  moonbeam: 2,
  'blade-barrier': 6,
};

/** A caster and a friend of it who have beaten the one foe there was. */
function beaten(): Battle {
  const battle = battleOf(
    [
      ['a', casterOf(SPELLS, { hp: 100 }), 5, 10],
      ['b', dummy({ hp: 100 }), 6, 10],
      ['foe', dummy(), 20, 10],
    ],
    { edition: '5.2.1', ground: openGround(COLS, 20) }
  );
  battle.round = 4;
  battle.turn = 'a';
  return battle;
}

function lay(battle: Battle, spell: string, at?: number): Beat[] {
  const a = fighterIn(battle, 'a');
  a.spent = freshTurn();
  const use = usesOf(battle, a, 'action').find(({ cast, standing }) => cast?.spell.id === spell && !standing)!;
  return perform(battle, a, use, at === undefined ? {} : { at }, rolls());
}

function lying(spell: string): StandingSpell {
  return { spell, from: 'a', level: 9, dc: 13, bonus: 0, plus: 0, turns: 10, cells: [0] };
}

/** Has the fight won, and what does not outlast it taken off the party. */
function win(battle: Battle): void {
  Object.assign(fighterIn(battle, 'foe'), { hp: 0, dead: true });
  seeToAfter(battle, rolls());
  clearAfterFight([fighterIn(battle, 'a'), fighterIn(battle, 'b')], battle.standing);
}

describe('what spells left once a fight is over', () => {
  it('lies on with its caster concentrating on it, till its time is up', () => {
    const battle = beaten();
    lay(battle, 'fog-cloud', cell(20, 10));
    const [{ turns }] = battle.standing;
    win(battle);
    expect(battle.standing.map(({ spell }) => spell)).toEqual(['fog-cloud']);
    expect(fighterIn(battle, 'a').holding).toBe('fog-cloud');
    wearBetweenFights(battle, turns - 1, rolls());
    expect([battle.standing.length, fighterIn(battle, 'a').holding]).toEqual([1, 'fog-cloud']);
    wearBetweenFights(battle, 1, rolls());
    expect([battle.standing.length, fighterIn(battle, 'a').holding]).toEqual([0, undefined]);
  });

  it('has the rounds the party sees to itself taken off it, and does nothing to them meanwhile', () => {
    const battle = beaten();
    lay(battle, 'moonbeam', cell(6, 10));
    const [{ turns }] = battle.standing;
    const b = fighterIn(battle, 'b');
    b.hp = 100;
    b.effects.push({ name: 'Claws', from: 'foe', condition: 'paralyzed', turns: 9, save: { ability: 'con', dc: 30 } });
    Object.assign(fighterIn(battle, 'foe'), { hp: 0, dead: true });
    const { rounds } = seeToAfter(battle, rolls());
    expect(rounds).toBeGreaterThan(5);
    expect([battle.standing[0].turns, b.hp]).toEqual([turns - rounds, 100]);
    expect(fighterIn(battle, 'a').holding).toBe('moonbeam');
  });

  it('is gone where whoever concentrates on it does so no more', () => {
    const battle = beaten();
    lay(battle, 'silence', cell(20, 10));
    fighterIn(battle, 'a').holding = undefined;
    win(battle);
    expect(battle.standing).toEqual([]);
  });

  it('is gone where a strong wind is about to disperse it', () => {
    const battle = beaten();
    lay(battle, 'fog-cloud', cell(20, 10));
    battle.standing[0].fadesAt = { round: 5, turn: 'a' };
    win(battle);
    expect(battle.standing).toEqual([]);
  });

  it('is told by no round of the fight before', () => {
    const battle = beaten();
    lay(battle, 'moonbeam', cell(20, 10));
    expect(battle.standing[0]).toMatchObject({ round: 4 });
    win(battle);
    expect([battle.standing[0].round, battle.standing[0].caught]).toEqual([undefined, undefined]);
  });

  it('harms whoever walks into it, and lets go of whoever walks out', () => {
    const battle = beaten();
    lay(battle, 'spike-growth', cell(20, 10));
    win(battle);
    const b = fighterIn(battle, 'b');
    b.at = cell(18, 10);
    expect(dealtTo(strollInto(battle, [{ fighter: b, from: cell(10, 10) }], rolls([4, 4], [4, 4])), 'b')).toEqual({
      piercing: 8,
    });
    const hushed = beaten();
    lay(hushed, 'silence', cell(20, 10));
    win(hushed);
    const other = fighterIn(hushed, 'b');
    other.at = cell(20, 10);
    strollInto(hushed, [{ fighter: other, from: cell(10, 10) }], rolls());
    expect(hasCondition(other, 'deafened')).toBe(true);
    other.at = cell(10, 10);
    strollInto(hushed, [{ fighter: other, from: cell(20, 10) }], rolls());
    expect(hasCondition(other, 'deafened')).toBe(false);
  });

  it('drifts on a turn of its caster at a time', () => {
    const battle = beaten();
    lay(battle, 'cloudkill', cell(14, 10));
    win(battle);
    const { centre } = battle.standing[0];
    wearBetweenFights(battle, 0.5, rolls());
    expect(battle.standing[0].centre).toBe(centre);
    wearBetweenFights(battle, 2, rolls());
    expect(battle.standing[0].centre! - centre!).toBe(4);
  });

  it('comes on its later turns by the rounds gone by', () => {
    const battle = beaten();
    battle.standing.push({ ...lying('storm-of-vengeance'), stage: 2 });
    win(battle);
    wearBetweenFights(battle, 3, rolls());
    expect(battle.standing[0].stage).toBe(5);
  });

  it('goes down to another floor where it goes about with somebody alone', () => {
    const [lies, about] = ['fog-cloud', 'spirit-guardians'].map((spell) => {
      const battle = beaten();
      lay(battle, spell, spell === 'fog-cloud' ? cell(20, 10) : undefined);
      return goneAlong(battle.standing).length;
    });
    expect([lies, about]).toEqual([0, 1]);
  });

  it('is given up for another spell by one no hand plays only where nobody fights anywhere near it', () => {
    const worth = (at: number, foe = cell(20, 10)): number => {
      const battle = beaten();
      fighterIn(battle, 'foe').at = foe;
      lay(battle, 'fog-cloud', at);
      const a = fighterIn(battle, 'a');
      a.spent = freshTurn();
      const bless = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'bless')!;
      return bestAim(battle, a, bless, temperOf(a)).worth;
    };
    expect(worth(cell(20, 15))).toBeLessThanOrEqual(0);
    expect(worth(cell(28, 10))).toBeLessThanOrEqual(0);
    expect(worth(cell(28, 10), cell(8, 10))).toBeGreaterThan(0);
  });
});
