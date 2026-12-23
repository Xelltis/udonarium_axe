import { freshTurn } from '@axe/domain/rules5e/battle';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { casterOf, rolls, seededDraw } from '@axe/testing/rules5e-fights';
import { does, doesTo, HIT, type Met, met, ONE, under } from '@axe/testing/rules5e-met';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;

const blowFor = (dice: string): AttackAction => ({
  kind: 'attack',
  name: 'Slash',
  text: '',
  to: 'melee',
  bonus: 6,
  reach: 5,
  hit: { damage: [{ dice, type: 'slashing' }] },
});

/** One held in webs beside a friend with so much of a blow, with whoever laid them so many cells off. */
function heldBeside(edition: RulesEdition, dice: string, spider = cell(18, 18)): Met & { id: string } {
  const at = met(edition, 'giant-spider', { hp: 80 }, { friend: { hp: 80, actions: [blowFor(dice)] } });
  does(at, 'Web', edition === '5.1' ? HIT : ONE);
  at.foe.at = spider;
  at.battle.turn = 'friend';
  at.friend.spent = freshTurn();
  return { ...at, id: tieIdOf('a', at.a.effects[0]) };
}

const aimOf = ({ battle }: Met, who: Met['a'], name = 'Slash') => {
  const use = usesOf(battle, who, 'action').find(
    ({ action, cast }) => action.name === name || cast?.spell.id === name
  )!;
  return bestAim(battle, who, use, temperOf(who));
};

describe('breaking what holds a friend, by one acting for itself', () => {
  it.each(['5.1', '5.2.1'] as const)('cuts the webs that hold a friend where no foe is in reach, %s', (edition) => {
    const at = heldBeside(edition, '2d6');
    expect(aimOf(at, at.friend)).toMatchObject({ aim: { targets: [at.id] } });
    at.friend.at = cell(7, 6);
    const beats = [1, 2, 3].flatMap((seed) => {
      at.friend.spent = freshTurn();
      return under(at.a).length > 0 ? (takeStep(at.battle, at.friend, seededDraw(seed)) ?? []) : [];
    });
    expect(beats.some((beat) => beat.is === 'struck' && beat.who === at.id)).toBe(true);
  });

  it('strikes at webs with what is likely to break them alone, and at a foe worth more', () => {
    const weak = heldBeside('5.2.1', '1');
    const strong = heldBeside('5.2.1', '5');
    expect(aimOf(strong, strong.friend).worth / aimOf(weak, weak.friend).worth).toBeCloseTo(5);
    const beside = heldBeside('5.2.1', '6d6', cell(8, 6));
    beside.a.maxHp = 5;
    beside.a.hp = 5;
    expect(aimOf(beside, beside.friend).aim.targets).toEqual(['foe']);
  });

  it('cuts what holds itself, and never what holds a foe or what its own side holds one by', () => {
    const at = heldBeside('5.2.1', '2d6');
    at.a.creature = { ...at.a.creature, actions: [blowFor('2d6')] };
    at.a.spent = freshTurn();
    expect(aimOf(at, at.a).aim.targets).toEqual([at.id]);
    at.a.side = 'foes';
    expect(aimOf(at, at.friend).aim.targets).toEqual(['a']);
    at.a.side = 'party';
    at.foe.side = 'party';
    expect(aimOf(at, at.friend).worth).toBe(0);
    at.foe.side = 'foes';
    at.a.hp = 0;
    expect(aimOf(at, at.friend).worth).toBe(0);
  });

  it('casts at webs what may be cast at things', () => {
    const at = met('5.2.1', 'giant-spider', { hp: 80 }, { friend: casterOf({ 'fire-bolt': 0, 'sacred-flame': 0 }) });
    does(at, 'Web', ONE);
    at.foe.dead = true;
    at.friend.spent = freshTurn();
    expect(aimOf(at, at.friend, 'fire-bolt').aim.targets).toEqual([tieIdOf('a', at.a.effects[0])]);
    expect(aimOf(at, at.friend, 'sacred-flame').worth).toBe(0);
  });

  it('cuts the tendril of a roper that drags a friend off, and not one that holds nobody', () => {
    const at = met('5.1', 'roper', { hp: 80 }, { friend: { hp: 80, actions: [blowFor('2d6')] } });
    doesTo(at, at.a, 'Tendril', HIT);
    at.foe.at = cell(13, 5);
    at.friend.spent = freshTurn();
    expect(aimOf(at, at.friend).aim.targets).toEqual(['had:foe|Tendril|0']);
    at.a.effects = [];
    expect(aimOf(at, at.friend).worth).toBe(0);
  });
});

describe('a rope let go of as it is thrown anew', () => {
  const rope = (at: Met) => {
    at.foe.spent = freshTurn();
    const use = usesOf(at.battle, at.foe, 'action').find(({ action }) => action.name === 'Entangling Rope')!;
    return { use, best: bestAim(at.battle, at.foe, use, temperOf(at.foe)) };
  };

  it('is worth less to throw at another while it holds one, and is thrown again where that costs nothing', () => {
    const at = met('5.2.1', 'erinyes', { hp: 80 }, { friend: { hp: 80 } });
    const free = rope(at);
    expect(free.best.worth).toBeGreaterThan(0);
    const four = Array.from({ length: 4 }, () => [1, 6] as const);
    perform(at.battle, at.foe, free.use, { targets: ['a'] }, rolls(ONE, ...four));
    expect(under(at.a)).toEqual(['restrained']);
    const again = rope(at).best;
    expect(again.worth).toBeGreaterThan(0);
    expect(again.worth).toBeLessThan(free.best.worth / 2);
    at.friend.dead = true;
    expect(rope(at).best.aim).toEqual({ targets: ['a'] });
    expect(rope(at).best.worth).toBeGreaterThan(again.worth / 2);
    at.friend.dead = false;
    at.a.dead = true;
    expect(rope(at).best).toMatchObject({ aim: { targets: ['friend'] } });
    expect(rope(at).best.worth).toBeCloseTo(free.best.worth);
  });
});
