import { letFall } from '@axe/domain/rules5e/aloft';
import { type Answer, AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { type Snare, spring } from '@axe/domain/rules5e/snares';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const PIT: Snare = { id: 't', kind: 'pit', cells: [], tier: 0 };

/** One who knows the spell, a friend some way off with so many hit points, and a foe out of the way. */
function falling(hp = 200, edition: Battle['edition'] = '5.2.1', col = 8, hex = false) {
  const battle = battleOf(
    [
      ['me', casterOf({ 'feather-fall': 1 }), 5, 5],
      ['pal', dummy({ hp }), col, 5],
      ['foe', dummy({ hp: 200 }), 18, 15],
    ],
    { edition }
  );
  if (hex) battle.ground.grid.type = 1;
  battle.turn = 'pal';
  battle.round = 1;
  const pal = fighterIn(battle, 'pal');
  battle.snares = [{ ...PIT, cells: [pal.at] }];
  return { battle, me: fighterIn(battle, 'me'), pal };
}

const caughtBy = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => (beat.is === 'use' && beat.spell === 'feather-fall' ? [beat.who] : []));
const harmOf = (beats: readonly Beat[], who: string) =>
  beats.reduce((sum, beat) => sum + (beat.is === 'hurt' && beat.who === who ? beat.amount : 0), 0);

describe('a spell cast as others begin to fall', () => {
  it.each(RULES_EDITIONS)('has one who falls into a pit land on its feet unhurt by the rules of %s', (edition) => {
    const { battle, me, pal } = falling(3, edition);
    const beats = spring(battle, battle.snares![0], pal, rolls([6, 6]));
    expect(caughtBy(beats)).toEqual(['me']);
    expect([harmOf(beats, 'pal'), hasCondition(pal, 'prone'), pal.up]).toEqual([0, false, -10]);
    expect(pal.effects.some(({ boon }) => boon?.sinks !== undefined)).toBe(false);
    expect(me.reacted).toBe(true);
  });

  it('leaves the fall as it is where nobody can cast it: too far off, out of sight or spent already', () => {
    const far = falling(3);
    far.me.at = 0;
    far.pal.at = 19 * 20 + 19;
    far.battle.snares = [{ ...PIT, cells: [far.pal.at] }];
    expect(caughtBy(spring(far.battle, far.battle.snares[0], far.pal, rolls([6, 6])))).toEqual([]);
    const blind = falling(3);
    blind.me.effects.push({ name: 'x', from: 'foe', condition: 'blinded' });
    expect(caughtBy(spring(blind.battle, blind.battle.snares![0], blind.pal, rolls([6, 6])))).toEqual([]);
    const spent = falling(3);
    spent.me.reacted = true;
    const beats = spring(spent.battle, spent.battle.snares![0], spent.pal, rolls([3, 6]));
    expect([caughtBy(beats), harmOf(beats, 'pal')]).toEqual([[], 3]);
  });

  it('is not spent by one left to itself on a fall that harms them little, nor on a foe', () => {
    const { battle, pal } = falling();
    expect(caughtBy(spring(battle, battle.snares![0], pal, rolls([6, 6])))).toEqual([]);
    const other = falling(3);
    const foe = fighterIn(other.battle, 'foe');
    foe.hp = 3;
    foe.at = other.pal.at + 1;
    expect(caughtBy(spring(other.battle, { ...PIT, cells: [foe.at] }, foe, rolls([6, 6])))).toEqual([]);
  });

  it('leaves what the pit is set with to harm them, and them on their feet', () => {
    const { battle, pal } = falling();
    battle.snares = [{ ...PIT, kind: 'spikes', cells: [pal.at] }];
    pal.up = 40;
    const beats = spring(battle, battle.snares[0], pal, rolls());
    const kinds = beats.flatMap((beat) => (beat.is === 'hurt' ? beat.parts.map(({ type }) => type) : []));
    expect([caughtBy(beats), kinds, hasCondition(pal, 'prone')]).toEqual([['me'], ['piercing'], false]);
  });

  it.each([
    ['squares', false],
    ['hexes', true],
  ])('brings those high up down sixty feet a round on %s, and to their feet at the last', (_, hex) => {
    const { battle, me, pal } = falling(200, '5.2.1', 8, hex);
    battle.snares = [];
    Object.assign(me, { up: 70, hp: 200, maxHp: 200 });
    pal.up = 100;
    const begun = letFall(battle, rolls());
    expect([caughtBy(begun), me.up, pal.up, harmOf(begun, 'pal')]).toEqual([['me'], 10, 40, 0]);
    expect(letFall(battle, rolls())).toEqual([]);
    battle.round = 2;
    const over = letFall(battle, rolls());
    expect(over.filter(({ is }) => is === 'fall')).toEqual([
      { is: 'fall', who: 'me', feet: 10 },
      { is: 'fall', who: 'pal', feet: 40 },
    ]);
    expect([pal.up, hasCondition(pal, 'prone'), me.hp, pal.hp]).toEqual([undefined, false, 200, 200]);
    expect(pal.effects.some(({ boon }) => boon?.sinks !== undefined)).toBe(false);
  });

  it('comes down all the way at once with no fight on', () => {
    const { battle, me, pal } = falling();
    Object.assign(battle, { snares: [], turn: '' });
    me.up = 70;
    pal.up = 100;
    letFall(battle, rolls());
    expect([me.up, pal.up, pal.hp]).toEqual([undefined, undefined, 200]);
  });

  it('is cast on five at the most, those who fall the farthest', () => {
    const battle = battleOf([
      ['me', casterOf({ 'feather-fall': 1 }), 5, 5],
      ...Array.from({ length: 6 }, (_, nth) => [`p${nth}`, dummy({ hp: 200 }), nth, 7] as const),
      ['foe', dummy(), 18, 15],
    ]);
    battle.turn = 'foe';
    for (let nth = 0; nth < 6; nth++) fighterIn(battle, `p${nth}`).up = 10 + nth * 10;
    letFall(battle, rolls());
    const hurt = battle.fighters.filter(({ hp, maxHp }) => hp < maxHp).map(({ id }) => id);
    expect(hurt).toEqual(['p0']);
    expect(fighterIn(battle, 'p5').up).toBeUndefined();
  });

  it('asks a hand whether to cast it, told of the harm, and leaves the fall as it is where it says no', () => {
    const run = (answers: readonly Answer[]): string[] | AskedNow => {
      const { battle, pal } = falling(200);
      battle.asking = askingWith(({ id }) => id !== 'me', answers);
      try {
        return caughtBy(spring(battle, battle.snares![0], pal, rolls([6, 6])));
      } catch (error) {
        if (error instanceof AskedNow) return error;
        throw error;
      }
    };
    const { asked } = run([]) as AskedNow;
    expect(asked).toMatchObject({ who: 'me', about: { is: 'damage', who: 'pal', name: 'falling', total: 4 } });
    const [option] = asked.options;
    expect(option).toMatchObject({ name: 'feather-fall', slot: 1, reaction: true });
    const settled = (pick: string) => run([{ key: asked.key, pick }]);
    expect([settled(option.id), settled(PASS)]).toEqual([['me'], []]);
  });
});
