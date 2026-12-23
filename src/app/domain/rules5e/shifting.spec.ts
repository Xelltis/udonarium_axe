import { type Battle, type Beat, freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { revert } from '@axe/domain/rules5e/changing';
import { takeStep } from '@axe/domain/rules5e/choose';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const COLS = 20;
const EDITIONS = ['5.1', '5.2.1'] as const;

/** A monster of the books and somebody of the party so many cells off, and a second one beside that. */
function meeting(edition: RulesEdition, monster: string, cells: number): Battle {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(monster), 5, 5],
      ['a', dummy({ hp: 300, conditionImmune: ['charmed'] }), 5 + cells, 5],
      ['b', dummy({ hp: 300, conditionImmune: ['charmed'] }), 5 + cells, 6],
    ],
    { edition }
  );
  battle.turn = 'foe';
  return battle;
}

/** Splits the board in two by a gap nobody leaps over, between the monster and the party. */
function parted(battle: Battle, end = 13): Battle {
  const ground = openGround(COLS, COLS);
  const cells = new Uint16Array(ground.cells);
  for (let row = 0; row < COLS; row++) for (let col = 8; col < end; col++) cells[row * COLS + col] |= GROUND.gap;
  battle.ground = { ...ground, cells };
  return battle;
}

/** Has the monster take a turn of its own by itself, and gives back what came of it. */
function takesTurn(battle: Battle): Beat[] {
  const foe = fighterIn(battle, 'foe');
  foe.spent = freshTurn();
  const beats: Beat[] = [];
  for (let steps = 0; steps < 40; steps++) {
    const step = takeStep(battle, foe, rolls());
    if (!step) return beats;
    beats.push(...step);
  }
  throw new Error('never ends its turn');
}

const changesIn = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'changes' ? [beat.into] : []));
const blowsIn = (beats: readonly Beat[]): number => beats.filter(({ is }) => is === 'attack').length;
const farOff = (battle: Battle): number =>
  feetBetween(battle.ground.grid, fighterIn(battle, 'foe'), fighterIn(battle, 'a'));

describe('a creature with shapes of its own that plays itself', () => {
  it('takes wings to come to those it has no other way to, and strikes them in that shape', () => {
    for (const edition of EDITIONS) {
      const battle = parted(meeting(edition, 'quasit', 10));
      fighterIn(battle, 'foe').used = { Scare: 1 };
      expect(changesIn([...takesTurn(battle), ...takesTurn(battle)]), edition).toEqual(['bat']);
      const beats = [...takesTurn(battle), ...takesTurn(battle)];
      expect(changesIn(beats), edition).toEqual([]);
      expect(farOff(battle), edition).toBe(5);
      expect(blowsIn(beats), edition).toBeGreaterThan(0);
    }
  });

  it('changes into nothing where it can come to them as it is', () => {
    for (const edition of EDITIONS) {
      const battle = meeting(edition, 'quasit', 14);
      fighterIn(battle, 'foe').used = { Scare: 1 };
      expect(changesIn([...takesTurn(battle), ...takesTurn(battle)]), edition).toEqual([]);
      expect(farOff(battle), edition).toBe(5);
      const afoot = meeting(edition, 'vampire', 14);
      fighterIn(afoot, 'foe').used = { Charm: 1, 'Children of the Night': 1 };
      expect(changesIn(takesTurn(afoot)), edition).toEqual([]);
    }
  });

  it('is a bat only till it is over what kept it from them, where it needs its own shape to strike in', () => {
    for (const edition of EDITIONS) {
      const battle = parted(meeting(edition, 'vampire', 10));
      fighterIn(battle, 'foe').used = { Charm: 1, 'Children of the Night': 1 };
      const beats = [takesTurn(battle), takesTurn(battle), takesTurn(battle), takesTurn(battle)].flat();
      expect(changesIn(beats), edition).toEqual(['bat', 'true']);
      expect(blowsIn(beats), edition).toBeGreaterThan(0);
    }
  });

  it('stays a bat for as long as it is over that, with nothing it could strike yet', () => {
    const battle = parted(meeting('5.1', 'vampire', 14), 18);
    fighterIn(battle, 'foe').used = { Charm: 1, 'Children of the Night': 1 };
    const over: string[][] = [];
    for (let turns = 0; turns < 4; turns++) over.push(changesIn(takesTurn(battle)));
    expect(over).toEqual([['bat'], [], ['true'], []]);
  });

  it('stays one where it comes down on the way as well, with no other way on from there', () => {
    const battle = parted(meeting('5.1', 'vampire', 14), 18);
    for (let row = 0; row < COLS; row++) battle.ground.cells[row * COLS + 11] = 0;
    const foe = fighterIn(battle, 'foe');
    foe.used = { Charm: 1, 'Children of the Night': 1 };
    expect([changesIn(takesTurn(battle)), foe.at % COLS]).toEqual([['bat'], 11]);
    expect([changesIn(takesTurn(battle)), foe.at % COLS]).toEqual([[], 17]);
  });

  it('is in the shape it fights in again as soon as that costs it no blow', () => {
    const older = meeting('5.1', 'werebear', 1);
    revert(older, fighterIn(older, 'foe'));
    expect(changesIn(takesTurn(older))).toEqual([]);
    fighterIn(older, 'a').at += 9;
    fighterIn(older, 'b').at += 9;
    expect(changesIn(takesTurn(older))).toEqual(['hybrid']);

    const newer = meeting('5.2.1', 'werewolf', 2);
    revert(newer, fighterIn(newer, 'foe'));
    const beats = takesTurn(newer);
    expect(changesIn(beats)).toEqual(['hybrid']);
    expect(blowsIn(beats)).toBeGreaterThan(0);
  });

  it('gets away as mist once badly hurt, and comes back when its wounds have closed, once in a fight', () => {
    const battle = meeting('5.1', 'vampire', 1);
    const foe = fighterIn(battle, 'foe');
    foe.hp = Math.floor(foe.maxHp / 3);
    expect(changesIn(takesTurn(battle))).toEqual(['mist']);
    expect(farOff(battle)).toBeGreaterThan(5);

    battle.round++;
    expect(changesIn(takesTurn(battle))).toEqual([]);
    foe.hp = foe.maxHp - 20;
    const beats = takesTurn(battle);
    expect(changesIn(beats)).toEqual(['true']);

    foe.hp = Math.floor(foe.maxHp / 3);
    foe.at = fighterIn(battle, 'a').at - 1;
    expect(changesIn(takesTurn(battle))).toEqual([]);
  });

  it('comes back out of mist after three rounds at the most, though nothing has healed it', () => {
    const battle = meeting('5.1', 'vampire', 1);
    const foe = fighterIn(battle, 'foe');
    foe.hp = 30;
    const changes: string[][] = [];
    for (; battle.round <= 4; battle.round++) changes.push(changesIn(takesTurn(battle)));
    expect(changes).toEqual([['mist'], [], [], ['true']]);
  });

  it('ends its turn as mist nowhere it would fall from as it comes back out of it', () => {
    const battle = parted(meeting('5.1', 'vampire', 13), 20);
    const [foe, a, b] = ['foe', 'a', 'b'].map((id) => fighterIn(battle, id));
    [foe.at, a.at, b.at] = [5 * COLS + 10, 5 * COLS + 9, 6 * COLS + 9];
    battle.ground.cells[a.at] = battle.ground.cells[b.at] = 0;
    foe.hp = 30;
    expect(changesIn(takesTurn(battle))).toEqual(['mist']);
    expect(battle.ground.cells[foe.at] & GROUND.gap).toBe(0);
  });

  it('strikes, and is mist till its next turn, where that takes it but a bonus action', () => {
    const battle = meeting('5.2.1', 'vampire', 1);
    const foe = fighterIn(battle, 'foe');
    foe.used = { Charm: 1 };
    foe.hp = 30;
    const first = takesTurn(battle);
    expect(blowsIn(first)).toBeGreaterThan(0);
    expect(changesIn(first)).toEqual(['mist']);
    expect([foe.shift, farOff(battle) > 5]).toEqual(['mist', true]);
    const second = takesTurn(battle);
    expect(changesIn(second)).toEqual(['true']);
    expect(blowsIn(second)).toBeGreaterThan(0);
  });
});
