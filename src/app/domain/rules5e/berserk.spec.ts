import { type Battle, type Beat, type Fighter, winnerOf } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, heal } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 20;
const at = (col: number, row = 0): number => row * COLS + col;

const told = <K extends Beat['is']>(beats: readonly Beat[], is: K) =>
  beats.filter((beat): beat is Extract<Beat, { is: K }> => beat.is === is);

/** A golem among the foes with so many hit points left, somebody of the party, and a friend of the golem. */
function withGolem(
  edition: RulesEdition,
  hp: number,
  {
    id = 'clay-golem',
    there = [12, 0] as [number, number],
    friend = [4, 0] as [number, number] | null,
    ground = undefined as BattleGround | undefined,
    hero = dummy({ hp: 200 }) as Creature,
  } = {}
): { battle: Battle; golem: Fighter; hero: Fighter; friend: Fighter } {
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster(id), 0, 0],
      ['me', hero, ...there],
      ...(friend ? ([['foe2', dummy({ hp: 200 }), ...friend]] as [string, Creature, number, number][]) : []),
    ],
    { edition, ...(ground ? { ground } : {}) }
  );
  battle.round = 2;
  const golem = fighterIn(battle, 'foe');
  golem.hp = hp;
  return { battle, golem, hero: fighterIn(battle, 'me'), friend: battle.fighters[2] };
}

/** Starts the turn of a golem by a face of its die, and goes through all it does in it. */
function playOut(battle: Battle, golem: Fighter, face = 6): Beat[] {
  const beats = beginTurn(battle, golem, rolls([face, 6]));
  for (let step = 0; step < 12; step++) {
    const done = takeStep(battle, golem, rolls());
    if (!done) break;
    beats.push(...done);
  }
  return [...beats, ...endTurn(battle, golem, rolls())];
}

const struck = (beats: readonly Beat[]): string[] => [...new Set(told(beats, 'attack').map(({ target }) => target))];

describe('a golem that may go berserk', () => {
  it('does on a 6 as its turn starts, at so many hit points by the older rules and bloodied by the newer', () => {
    const goes = (edition: RulesEdition, id: string, hp: number, face: number) => {
      const { battle, golem } = withGolem(edition, hp, { id });
      const beats = told(beginTurn(battle, golem, rolls([face, 6])), 'berserk');
      return [golem.side, beats.map((beat) => [beat.on, beat.face])];
    };
    expect(goes('5.1', 'clay-golem', 60, 6)).toEqual(['wild', [[true, 6]]]);
    expect(goes('5.1', 'clay-golem', 60, 5)).toEqual(['foes', [[false, 5]]]);
    expect(goes('5.1', 'clay-golem', 61, 6)).toEqual(['foes', []]);
    expect(goes('5.1', 'flesh-golem', 40, 6)).toEqual(['wild', [[true, 6]]]);
    expect(goes('5.1', 'flesh-golem', 41, 6)).toEqual(['foes', []]);
    for (const id of ['clay-golem', 'flesh-golem']) {
      const half = Math.floor(rulesShelf('5.2.1').monster(id).hp / 2);
      expect(goes('5.2.1', id, half, 6)).toEqual(['wild', [[true, 6]]]);
      expect(goes('5.2.1', id, half + 1, 6)).toEqual(['foes', []]);
    }
  });

  it('rolls no more while it is berserk', () => {
    const { battle, golem } = withGolem('5.1', 30);
    beginTurn(battle, golem, rolls([6, 6]));
    expect(told(beginTurn(battle, golem, rolls([1, 6])), 'berserk')).toEqual([]);
    expect([golem.side, golem.effects.filter(({ wild }) => wild)]).toEqual(['wild', [expect.anything()]]);
  });

  it('comes to itself with all its hit points by the older rules, and no longer bloodied by the newer', () => {
    for (const edition of EDITIONS) {
      const { battle, golem } = withGolem(edition, 30);
      beginTurn(battle, golem, rolls([6, 6]));
      const half = Math.floor(golem.maxHp / 2);
      const some = heal(battle, golem, half - 30, 'x');
      expect([golem.side, told(some, 'berserk')]).toEqual(['wild', []]);
      const more = heal(battle, golem, 1, 'x');
      expect(golem.side).toBe(edition === '5.1' ? 'wild' : 'foes');
      const rest = heal(battle, golem, golem.maxHp, 'x');
      expect([golem.side, golem.home, golem.effects]).toEqual(['foes', undefined, []]);
      expect(told([...more, ...rest], 'berserk')).toEqual([{ is: 'berserk', who: 'foe', on: false }]);
    }
  });
});

describe('a golem gone berserk', () => {
  it('goes for the nearest it sees, of whichever side', () => {
    for (const edition of EDITIONS) {
      const near = withGolem(edition, 30);
      expect(struck(playOut(near.battle, near.golem))).toEqual(['foe2']);
      const other = withGolem(edition, 30, { there: [4, 0], friend: [8, 0] });
      expect(struck(playOut(other.battle, other.golem))).toEqual(['me']);
      const sane = withGolem(edition, 30);
      expect(struck(playOut(sane.battle, sane.golem, 1))).not.toContain('foe2');
    }
  });

  it('goes past a nearer one it does not see', () => {
    const { battle, golem, friend } = withGolem('5.2.1', 30, { there: [6, 0] });
    bring(battle, friend, { is: 'invisible' }, { name: 'x', by: 'foe2' });
    expect(struck(playOut(battle, golem))).toEqual(['me']);
  });

  it('strikes one that lies there dying, being the nearest creature all the same', () => {
    const { battle, golem, hero } = withGolem('5.2.1', 30, { there: [3, 0], friend: [8, 0] });
    hero.hp = 0;
    bring(battle, hero, { is: 'unconscious' }, { name: 'Fallen', by: 'me' });
    expect(struck(playOut(battle, golem))[0]).toBe('me');
  });

  it('strikes at things with nobody near enough, and comes nearer whom it sees', () => {
    const { battle, golem } = withGolem('5.2.1', 30, { there: [18, 0], friend: null });
    const beats = playOut(battle, golem);
    expect(told(beats, 'smash')).toEqual([{ is: 'smash', who: 'foe' }]);
    expect([struck(beats), golem.at > 0]).toEqual([[], true]);
  });

  it('strikes at things where it sees nobody', () => {
    const ground = openGround(COLS, 3);
    for (let row = 0; row < 3; row++) ground.cells[at(4, row)] = GROUND.solid | GROUND.opaque;
    const { battle, golem } = withGolem('5.2.1', 30, { ground, friend: null });
    const beats = playOut(battle, golem);
    expect([told(beats, 'smash').length, struck(beats)]).toEqual([1, []]);
  });

  it('takes no orders, and is left alone by its own while there is anybody else', () => {
    const { battle, golem, friend } = withGolem('5.2.1', 30, { friend: [3, 0] });
    beginTurn(battle, golem, rolls([6, 6]));
    expect(handUsesOf(battle, golem).length).toBeGreaterThan(0);
    battle.turn = friend.id;
    const beats: Beat[] = [];
    for (let step = 0; step < 6; step++) beats.push(...(takeStep(battle, friend, rolls()) ?? []));
    expect(struck(beats)).not.toContain('foe');
  });

  it('keeps the fight going for the side it is of', () => {
    const { battle, golem, hero, friend } = withGolem('5.2.1', 30);
    beginTurn(battle, golem, rolls([6, 6]));
    friend.dead = true;
    expect(winnerOf(battle)).toBeNull();
    hero.dead = true;
    expect(winnerOf(battle)).toBe('foes');
    hero.dead = undefined;
    golem.dead = true;
    expect(winnerOf(battle)).toBe('party');
  });
});
