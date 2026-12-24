import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strikeThing } from '@axe/domain/rules5e/blows';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { depthOf } from '@axe/domain/rules5e/snares';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const CLUB = 'thunderous-greatclub/Greatclub';
const BLOW = blowOfItem(CLUB);
const CLAP = partOf(CLUB, 'clap');
const QUAKE = partOf(CLUB, 'quake');
const cell = (col: number, row: number) => row * 20 + col;

/** One with the club in hand in the middle of a floor, a foe beside them, and more a way off. */
function met(): { battle: Battle; me: Fighter } {
  const armed = armedHero('fighter', '5.2.1', [{ of: 'greatclub', count: 1 }], {
    level: 1,
    picks: { people: 'dwarf', past: 'criminal' },
  });
  const battle = battleOf([
    ['me', withGear(armed, [CLUB], '5.2.1'), 8, 8],
    ['foe', dummy({ hp: 100, ac: 1 }), 9, 8],
    ['foe-2', dummy({ hp: 100, ac: 1 }), 13, 8],
    ['foe-3', dummy({ hp: 100, ac: 1 }), 5, 8],
  ]);
  battle.turn = 'me';
  const me = fighterIn(battle, 'me');
  me.grip = [BLOW];
  return { battle, me };
}

const lies = (battle: Battle): string[] =>
  battle.fighters.filter(({ effects }) => effects.some(({ condition }) => condition === 'prone')).map(({ id }) => id);

function does(
  { battle, me }: ReturnType<typeof met>,
  name: string,
  at: number,
  ...dice: Parameters<typeof rolls>
): Beat[] {
  const beats = doByHand(battle, me, { key: `action/spell/${name}/0`, at }, rolls(...dice));
  if (!beats) throw new Error(`cannot do ${name}`);
  return beats;
}

describe('a greatclub that thunders', () => {
  it('makes its bearer as strong as 20 and deals thunder to whatever creature it hits', () => {
    const { battle, me } = met();
    expect(me.creature.scores[0]).toBe(20);
    const beats = doByHand(
      battle,
      me,
      { key: `action/blow/${BLOW}`, targets: ['foe'] },
      rolls([15, 20], [8, 8], [5, 8])
    );
    expect(dealtTo(beats ?? [], 'foe')).toEqual({ bludgeoning: 13, thunder: 5 });
  });

  it('knocks down those in a cone who fail with a clap that is heard 300 feet off, and harms none of them', () => {
    const at = met();
    const beats = does(at, CLAP, cell(9, 8), [2, 20], [2, 20]);
    expect(lies(at.battle)).toEqual(['foe', 'foe-2']);
    expect(beats.filter(({ is }) => is === 'hurt')).toEqual([]);
    expect(beats.find(({ is }) => is === 'booms')).toMatchObject({ feet: 300 });
    expect(beats.filter(({ is }) => is === 'save')).toEqual([
      expect.objectContaining({ who: 'foe', dc: 15 }),
      expect.objectContaining({ who: 'foe-2', dc: 15 }),
    ]);
  });

  it('harms what stands in the cone of itself, and strikes a thing harder than a creature', () => {
    const things = [{ id: 'c1', kind: 'sarcophagus', cells: [cell(10, 7)] }];
    const at = met();
    at.battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
    const struck = (beats: readonly Beat[] | null) =>
      (beats ?? []).flatMap((beat) =>
        beat.is === 'struck' ? [[beat.who, ...beat.parts.map(({ type, amount }) => `${amount} ${type}`)]] : []
      );
    const COFFIN = 'fix:thing:sarcophagus:c1';
    expect(struck(does(at, CLAP, cell(9, 8)))).toEqual([[COFFIN, '15 thunder']]);
    at.me.spent = freshTurn();
    at.me.at = cell(10, 8);
    fighterIn(at.battle, 'foe').at = cell(2, 2);
    const order = { key: `action/blow/${BLOW}`, targets: [COFFIN] };
    const beats = doByHand(at.battle, at.me, order, rolls([19, 20], [8, 8], [2, 8], [3, 8], [4, 8]));
    expect(struck(beats)).toEqual([[COFFIN, '13 bludgeoning', '9 thunder']]);
  });

  it('thunders at no thing that somebody has on them', () => {
    const { battle, me } = met();
    const things = [{ id: 'c1', kind: 'sarcophagus', cells: [cell(9, 9)] }];
    battle.floor = { things: () => things as never, doors: new Set(), natural: false, isKnown: () => true };
    const carried = { ...thingIn(battle, 'fix:thing:sarcophagus:c1')!, of: 'foe' };
    const beats = strikeThing(battle, me, blowOf(me.creature, BLOW), carried, rolls([19, 20], [8, 8]));
    const kinds = beats.flatMap((one) => (one.is === 'struck' ? one.parts.map(({ type }) => type) : []));
    expect(kinds).toEqual(['bludgeoning']);
  });

  it('shakes everybody on the ground about where it strikes, its bearer too, and opens a fissure there', () => {
    const at = met();
    const beats = does(at, QUAKE, cell(9, 8), [2, 20], [2, 20], [2, 20], [2, 20]);
    expect(lies(at.battle)).toEqual(['me', 'foe', 'foe-2', 'foe-3']);
    expect(beats.filter(({ is }) => is === 'save').map((beat) => beat.is === 'save' && beat.dc)).toEqual(
      expect.arrayContaining([20])
    );
    const fissures = (at.battle.snares ?? []).filter(({ kind }) => kind === 'fissure');
    expect(new Set(fissures.map(({ id }) => id.split('-', 2).join('-'))).size).toBe(1);
    expect(new Set(fissures.map(depthOf))).toEqual(new Set([30]));
    expect(at.battle.standing).toEqual([]);
    const wide = met();
    fighterIn(wide.battle, 'foe-3').at = cell(18, 8);
    does(wide, QUAKE, cell(9, 8), [2, 20], [2, 20], [2, 20], [2, 20]);
    expect(lies(wide.battle)).toContain('foe-3');
  });

  /** A quake of the club where one far from it has walls of stone up, a friend or a foe of its bearer. */
  function quakingAt(maker: 'foe' | 'friend', hp?: number) {
    const at = met();
    const mason = fighterIn(at.battle, 'foe-2');
    mason.creature = casterOf({ 'wall-of-stone': 5 }, { hp: 100 });
    mason.at = cell(13, 3);
    if (maker === 'friend') mason.side = 'party';
    const wall = usesOf(at.battle, mason, 'action').find(({ cast }) => cast?.spell.id === 'wall-of-stone')!;
    perform(at.battle, mason, wall, { wall: { points: [cell(4, 12), cell(13, 12)] } }, rolls());
    mason.at = cell(19, 19);
    fighterIn(at.battle, 'foe-3').at = cell(6, 11);
    const [standing] = at.battle.standing;
    const sections = standing.wall?.sections ?? [];
    if (hp !== undefined) for (const one of sections) one.hp = hp;
    const was = sections.map((one) => one.hp);
    const beats = does(at, QUAKE, cell(9, 8), [20, 20], [20, 20], [20, 20], [20, 20]);
    return { battle: at.battle, was, beats, now: sections.map((one) => one.hp), standing };
  }

  it('deals the walls on the ground there fifty points, those of a friend among them', () => {
    for (const maker of ['foe', 'friend'] as const) {
      const { battle, now, standing, was } = quakingAt(maker);
      expect(was.length, maker).toBeGreaterThan(2);
      expect(battle.standing).toContain(standing);
      const lost = was.map((hp, nth) => hp - now[nth]);
      expect(lost.filter((hp) => hp === 50).length, maker).toBeGreaterThan(0);
      expect(
        lost.every((hp) => hp >= 50),
        maker
      ).toBe(true);
    }
  });

  it('asks for the quake and its fissure alone, and nothing for the walls that come down', () => {
    const { beats, now } = quakingAt('foe', 20);
    expect(now.every((hp) => hp <= 0)).toBe(true);
    expect(beats.filter((beat) => beat.is === 'save' && beat.who === 'foe-3').length).toBe(2);
  });

  it('leaves whoever flies standing in a quake, and quakes once a day', () => {
    const at = met();
    const flier = fighterIn(at.battle, 'foe-2');
    flier.up = 10;
    flier.creature = { ...flier.creature, speed: { walk: 30, fly: 30 } };
    does(at, QUAKE, cell(9, 8), [2, 20], [2, 20], [2, 20], [2, 20]);
    expect(lies(at.battle)).not.toContain('foe-2');
    at.me.spent = freshTurn();
    at.me.effects = [];
    const uses = handUsesOf(at.battle, at.me);
    const isReady = (deed: string) => uses.find(({ name }) => name === deed)?.isReady;
    expect([isReady(QUAKE), isReady(CLAP)]).toEqual([false, true]);
    at.me.grip = [];
    const names = usesOf(at.battle, at.me, 'action').map(({ action }) => action.name);
    expect(names.filter((name) => name === CLAP || name === QUAKE)).toEqual([]);
  });
});
