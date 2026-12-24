import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { exposeToFire } from '@axe/domain/rules5e/burning-webs';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { splash } from '@axe/domain/rules5e/soaking';
import { cellsOfStanding, driftStanding } from '@axe/domain/rules5e/standing-spells';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const SPELL = 'create-or-destroy-water';

/** One who makes and destroys water, a friend beside it, and a foe that casts what is put out. */
function fight(edition: RulesEdition = '5.2.1', hex = false) {
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 1 }, { hp: 200 }), 5, 10],
      ['pal', dummy({ hp: 200 }), 6, 10],
      ['foe', casterOf({ 'fog-cloud': 1, cloudkill: 5, web: 2 }, { hp: 200 }), 18, 10],
    ],
    { edition }
  );
  if (hex) battle.ground.grid.type = 1;
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal'), foe: fighterIn(battle, 'foe') };
}

/** Has the foe put a spell with its middle at a cell. */
function lay(battle: Battle, foe: Fighter, spell: string, at: number): void {
  battle.turn = 'foe';
  const use = handUsesOf(battle, foe).find(({ name }) => name === spell)!;
  doByHand(battle, foe, { key: use.key, at }, rolls());
  battle.turn = 'me';
}

const waysOf = (battle: Battle, me: Fighter) => [
  ...new Set(handUsesOf(battle, me).flatMap(({ name, way, isReady }) => (name === SPELL && isReady ? [way] : []))),
];
const cast = (battle: Battle, me: Fighter, way: string, at: number, slot = 1) =>
  doByHand(battle, me, { key: `action/spell/${SPELL}/${slot}/${way}`, at }, rolls());

describe('water made or destroyed by a spell', () => {
  it.each(RULES_EDITIONS)('has the fog in a cube be gone and the rest of it stay, by the rules of %s', (edition) => {
    const { battle, me, pal, foe } = fight(edition);
    lay(battle, foe, 'fog-cloud', pal.at);
    const before = cellsOfStanding(battle, battle.standing[0]).size;
    expect(cast(battle, me, 'dry', pal.at)).toContainEqual({
      is: 'works',
      who: 'me',
      name: SPELL,
      wrought: { is: 'dried', at: pal.at },
    });
    const left = cellsOfStanding(battle, battle.standing[0]);
    expect([left.has(pal.at), left.has(me.at)]).toEqual([false, false]);
    expect(before - left.size).toBeGreaterThanOrEqual(30);
    expect(left.size).toBeGreaterThan(0);
  });

  it('leaves alone what lies there and is no fog', () => {
    const { battle, me, pal, foe } = fight();
    lay(battle, foe, 'web', pal.at);
    expect(waysOf(battle, me)).toEqual([]);
    lay(battle, foe, 'fog-cloud', pal.at);
    const webs = battle.standing.find(({ spell }) => spell === 'web')!;
    const before = [...webs.cells!];
    cast(battle, me, 'dry', pal.at);
    expect(webs.cells).toEqual(before);
  });

  it('ends a fog no cell of is left, a cube of a higher slot being five feet wider for each level', () => {
    const left = (slot: number) => {
      const { battle, me, pal, foe } = fight();
      Object.assign(
        me.creature.actions!.find(({ kind }) => kind === 'spells')!,
        { slots: { 1: 1, 5: 1 } }
      );
      lay(battle, foe, 'fog-cloud', pal.at);
      cast(battle, me, 'dry', pal.at, slot);
      return [battle.standing.length, foe.holding];
    };
    expect([left(1), left(5)]).toEqual([
      [1, 'fog-cloud'],
      [0, undefined],
    ]);
  });

  it.each([
    ['squares', false],
    ['hexes', true],
  ])('leaves its hole in a fog that rolls on, on %s', (_, hex) => {
    const { battle, me, pal, foe } = fight('5.2.1', hex);
    lay(battle, foe, 'cloudkill', pal.at);
    cast(battle, me, 'dry', pal.at);
    const [fog] = battle.standing;
    const [centre, size] = [fog.centre!, fog.cells!.length];
    driftStanding(battle, foe, rolls());
    expect(fog.centre).toBe(centre - 2);
    expect([fog.cells!.includes(centre - 2), fog.cells!.length <= size]).toEqual([false, true]);
  });

  it('puts out what burns in its rain: webs, and what goes on burning somebody', () => {
    const { battle, me, pal, foe } = fight('5.1');
    lay(battle, foe, 'web', pal.at);
    exposeToFire(battle, [pal.at, pal.at + 1]);
    pal.effects.push({
      name: 'x',
      from: 'foe',
      festers: { damage: [{ dice: '1d4', type: 'fire' }], tended: { how: 'douse' } },
    });
    expect(battle.standing[0].alight).toHaveLength(1);
    cast(battle, me, 'rain', pal.at);
    expect(battle.standing[0].alight).toBeUndefined();
    expect(battle.standing[0].cells).toContain(pal.at);
    expect(pal.effects.some(({ name }) => name === 'x')).toBe(false);
  });

  it('may be cast to do so only where there is a flame or fog, and to fill a vessel with no fight on', () => {
    const { battle, me, pal, foe } = fight();
    const aside = () => {
      const ways = asideUsesOf(battle, me).flatMap(({ name, way, isReady }) =>
        name === SPELL && isReady ? [way] : []
      );
      return [...new Set(ways)];
    };
    expect([waysOf(battle, me), aside()]).toEqual([[], ['vessel']]);
    lay(battle, foe, 'fog-cloud', pal.at);
    expect([waysOf(battle, me), aside()]).toEqual([['dry'], ['dry', 'vessel']]);
  });

  it('goes no farther than thirty feet off, nor behind a wall', () => {
    const { battle, me, pal, foe } = fight();
    lay(battle, foe, 'fog-cloud', pal.at);
    expect(cast(battle, me, 'dry', me.at + 7)).toBeNull();
    expect(cast(battle, me, 'dry', me.at + 6)).not.toBeNull();
  });

  it('is of worth to one left to itself with its friends in a deadly fog, and of none with nobody in it', () => {
    const worthOf = (at: (pal: Fighter) => number, spell: string) => {
      const { battle, me, pal, foe } = fight();
      lay(battle, foe, spell, at(pal));
      const use = usesOf(battle, me, 'action').find((one) => one.cast?.way === 'dry')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worthOf((pal) => pal.at, 'cloudkill')).toBeGreaterThan(5);
    expect(worthOf((pal) => pal.at + 9, 'cloudkill')).toBe(0);
    expect(worthOf((pal) => pal.at, 'fog-cloud')).toBe(0);
  });
});

describe('rain on one that water harms', () => {
  /** A fight with a fire elemental of an edition as the foe. */
  function byFire(edition: RulesEdition) {
    const battle = battleOf(
      [
        ['me', casterOf({ [SPELL]: 1 }, { hp: 200 }), 5, 10],
        ['foe', { ...rulesShelf(edition).monster('fire-elemental'), hp: 102 }, 9, 10],
        ['foe2', dummy({ hp: 100 }), 9, 12],
      ],
      { edition }
    );
    return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
  }

  it.each([
    ['5.1', 1],
    ['5.2.1', 4],
  ] as const)('harms it for each whole gallon of the ten that falls on it (%s)', (edition, each) => {
    const { battle, me, foe } = byFire(edition);
    expect(waysOf(battle, me)).toEqual(['rain']);
    const beats = doByHand(battle, me, { key: `action/spell/${SPELL}/1/rain`, at: foe.at }, rolls([4, 6]));
    expect([dealtTo(beats ?? [], 'foe'), dealtTo(beats ?? [], 'foe2')]).toEqual([{ cold: each }, {}]);
  });

  it('harms it nothing where less than a gallon of it falls on it', () => {
    const { battle, me, foe } = byFire('5.2.1');
    Object.assign(
      me.creature.actions!.find(({ kind }) => kind === 'spells')!,
      { slots: { 1: 1, 5: 1 } }
    );
    cast(battle, me, 'rain', foe.at, 5);
    expect(foe.hp).toBe(102);
    const beside = byFire('5.2.1');
    cast(beside.battle, beside.me, 'rain', beside.me.at);
    expect(beside.foe.hp).toBe(102);
  });

  it('is splashed on it a gallon at a time, whoever pours it, and does nothing to anybody else', () => {
    const { battle, foe } = byFire('5.2.1');
    const other = fighterIn(battle, 'foe2');
    expect(dealtTo(splash(battle, foe, 5.5, rolls([1, 6], [2, 6], [3, 6], [4, 6], [5, 6])), 'foe')).toEqual({
      cold: 15,
    });
    expect(splash(battle, other, 5, rolls())).toEqual([]);
  });

  it.each(RULES_EDITIONS)('is nothing to a vampire, whom only water that runs harms (%s)', (edition) => {
    const { battle, me, foe } = byFire(edition);
    foe.creature = rulesShelf(edition).monster('vampire');
    expect(waysOf(battle, me)).toEqual([]);
    expect(splash(battle, foe, 5, rolls())).toEqual([]);
  });

  it('is of worth to one left to itself by the harm it does', () => {
    const { battle, me } = byFire('5.2.1');
    const use = usesOf(battle, me, 'action').find((one) => one.cast?.way === 'rain')!;
    const { worth, aim } = bestAim(battle, me, use, temperOf(me));
    expect(worth).toBeGreaterThan(0);
    expect(aim.at).toBeDefined();
  });
});
