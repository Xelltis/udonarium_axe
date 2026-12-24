import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, atLeisure, doAside, mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { cellsToPutAt, type HandUse } from '@axe/domain/rules5e/hand';
import { die } from '@axe/domain/rules5e/harm';
import { raises } from '@axe/domain/rules5e/raising';
import { type Remains, remainsAbout } from '@axe/domain/rules5e/remains';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
/** The rounds of 24 hours. */
const DAY = 14400;

const cell = (col: number, row: number): number => row * 20 + col;
const corpse = (id: string, col: number, row: number): Remains => ({ id, at: cell(col, row), span: 1, of: 'corpse' });
const bones = (id: string, col: number, row: number): Remains => ({ id, at: cell(col, row), span: 1, of: 'bones' });

interface Laid {
  edition: RulesEdition;
  remains?: readonly Remains[];
  slot?: number;
  spell?: string;
  others?: readonly (readonly [id: string, creature: Creature, col: number, row: number])[];
}

/** A priest who knows one of the spells that make the dead rise, with some of the dead about and no fight on. */
function graveside({ edition, remains = [], spell = 'animate-dead', slot = 3, others = [] }: Laid): Battle {
  const battle = battleOf([['a', casterOf({ [spell]: slot }), 5, 5], ...others], { edition });
  battle.remains = remains;
  return battle;
}

const usesFor = (battle: Battle, way: string, slot?: number): HandUse[] =>
  asideUsesOf(battle, fighterIn(battle, 'a')).filter(
    (use) => use.isReady && (use.how ?? use.way) === way && (slot === undefined || use.slot === slot)
  );

/** Has the priest cast it one way at some cells, or on some of those it has, out of a slot. */
function cast(battle: Battle, use: HandUse | undefined, order: { points?: number[]; targets?: string[] }): Beat[] {
  if (!use) throw new Error('it cannot be cast so');
  const at = use.asks === 'place' ? { at: order.points?.[0] } : {};
  const beats = doAside(battle, fighterIn(battle, 'a'), { key: use.key, ...order, ...at }, rolls());
  if (!beats) throw new Error('it was not cast');
  return beats;
}

const raised = (battle: Battle): Fighter[] => battle.fighters.filter(({ calledBy, dead }) => calledBy === 'a' && !dead);
const kinds = (battle: Battle): string[] => raised(battle).map(({ creature }) => creature.id);

describe.each(EDITIONS)('the dead made to rise, by %s', (edition) => {
  it('come out of the bones or the body picked, a skeleton out of bones and a zombie out of a body', () => {
    const lie = [corpse('orc', 6, 5), bones('heap', 5, 6)];
    for (const [one, kind] of [
      [lie[0], 'zombie'],
      [lie[1], 'skeleton'],
    ] as const) {
      const battle = graveside({ edition, remains: lie });
      const [use] = usesFor(battle, 'raise', 3);
      expect(use.asks).toBe('place');
      const beats = cast(battle, use, { points: [one.at] });
      expect(kinds(battle)).toEqual([kind]);
      expect(raised(battle)[0].at).toBe(one.at);
      expect(beats.find(({ is }) => is === 'summon')).toMatchObject({ rises: { from: one.id, as: 'body' } });
      expect(remainsAbout(battle).map(({ id }) => id)).toEqual([lie.find((other) => other !== one)!.id]);
    }
  });

  it('are none where there is nothing they could come out of within 10 feet', () => {
    for (const remains of [[], [corpse('orc', 8, 5)]]) {
      const battle = graveside({ edition, remains });
      expect(usesFor(battle, 'raise')).toEqual([]);
      expect(usesFor(battle, 'renew')).toEqual([]);
    }
    const battle = graveside({ edition, remains: [corpse('orc', 7, 5)] });
    const [use] = usesFor(battle, 'raise', 3);
    const [at, priest] = atLeisure(battle, fighterIn(battle, 'a'));
    expect(cellsToPutAt(at, priest, use.key)).toEqual([cell(7, 5)]);
    expect(mayDoAside(battle, fighterIn(battle, 'a'), { key: use.key, at: cell(6, 5) })).toBe(false);
  });

  it('come out of bodies that lie apart, where several fell at one place', () => {
    const battle = graveside({ edition, remains: [corpse('one', 6, 5), corpse('two', 6, 5), corpse('three', 6, 5)] });
    const lie = remainsAbout(battle).map(({ at }) => at);
    expect(lie[0]).toBe(cell(6, 5));
    expect(new Set(lie).size).toBe(3);
    const [use] = usesFor(battle, 'raise', 4);
    cast(battle, use, { points: lie });
    expect(raised(battle).map(({ at }) => at)).toEqual(lie);
  });

  it('are two more for each level of the slot above its own, each out of another', () => {
    const lie = [corpse('one', 6, 5), corpse('two', 7, 5), bones('heap', 5, 7), corpse('four', 4, 5)];
    const battle = graveside({ edition, remains: lie });
    const [use] = usesFor(battle, 'raise', 4);
    expect([use.asks, use.most, use.calls]).toEqual(['places', 3, 3]);
    const priest = fighterIn(battle, 'a');
    expect(mayDoAside(battle, priest, { key: use.key, points: [lie[0].at, lie[0].at] })).toBe(false);
    cast(battle, use, { points: [lie[0].at, lie[2].at] });
    expect(kinds(battle).sort()).toEqual(['skeleton', 'zombie']);
    expect(remainsAbout(battle).map(({ id }) => id)).toEqual(['two', 'four']);
  });

  it('come out of those of the fight who lie dead, small or medium folk and nobody else', () => {
    const { monster } = rulesShelf(edition);
    const battle = graveside({
      edition,
      others: [
        ['foe-orc', dummy(), 6, 5],
        ['foe-wolf', monster('wolf'), 4, 5],
        ['foe-ogre', dummy({ size: 'large' }), 5, 6],
        ['foe-ash', dummy(), 5, 4],
      ],
    });
    for (const one of battle.fighters.slice(1)) die(battle, one, rolls());
    fighterIn(battle, 'foe-ash').dust = true;
    expect(remainsAbout(battle).map(({ id }) => id)).toEqual(['foe-orc']);
    cast(battle, usesFor(battle, 'raise', 3)[0], { points: [cell(6, 5)] });
    expect(kinds(battle)).toEqual(['zombie']);
    const orc = fighterIn(battle, 'foe-orc');
    expect(orc.risen).toBe('body');
    expect(raises(battle, rulesShelf(edition).spellOf('revivify')!, orc)).toBe(false);
    expect(raises(battle, rulesShelf(edition).spellOf('true-resurrection')!, orc)).toBe(true);
  });

  it('leave their own bones or body as they are brought down, for the dead to be made of again', () => {
    const battle = graveside({ edition, remains: [bones('heap', 6, 5)] });
    cast(battle, usesFor(battle, 'raise', 3)[0], { points: [cell(6, 5)] });
    const [skeleton] = raised(battle);
    expect(die(battle, skeleton, rolls()).map(({ is }) => is)).toContain('dead');
    expect(remainsAbout(battle)).toMatchObject([{ id: skeleton.id, of: 'bones', hadRisen: true }]);
    cast(battle, usesFor(battle, 'raise', 3)[0], { points: [skeleton.at] });
    expect(kinds(battle)).toEqual(['skeleton']);
  });

  it('know yet the languages that whoever they are made of knew in life, by the newer rules one of them and Common', () => {
    const orc: Remains = { ...corpse('orc', 6, 5), tongues: ['goblin', 'orc'] };
    const battle = graveside({ edition, remains: [orc] });
    cast(battle, usesFor(battle, 'raise', 3)[0], { points: [orc.at] });
    const [zombie] = raised(battle);
    const known = edition === '5.1' ? ['goblin', 'orc'] : ['common', 'goblin'];
    expect(zombie.creature.tongues).toEqual(known);
    die(battle, zombie, rolls());
    expect(remainsAbout(battle)).toMatchObject([{ id: zombie.id, tongues: known }]);
  });

  it('obey for a day, and are nobody’s friends after', () => {
    const battle = graveside({ edition, remains: [corpse('orc', 6, 5)] });
    cast(battle, usesFor(battle, 'raise', 3)[0], { points: [cell(6, 5)] });
    const [zombie] = raised(battle);
    expect(wearBetweenFights(battle, DAY - 1, rolls())).toEqual([]);
    expect([zombie.side, zombie.calledBy]).toEqual(['party', 'a']);
    expect(wearBetweenFights(battle, 1, rolls())).toContainEqual({ is: 'turnOn', who: zombie.id });
    expect([zombie.side, zombie.calledBy, zombie.dead ?? false]).toEqual(['foes', undefined, false]);
  });

  it('are taken hold of again for a day by casting it on them, four of them and two more a level', () => {
    const lie = [6, 7, 8, 9, 10].map((col) => corpse(`c${col}`, col, 5));
    const battle = graveside({ edition, remains: lie });
    const priest = fighterIn(battle, 'a');
    priest.at = cell(8, 6);
    for (const { at } of lie)
      cast(battle, usesFor(battle, 'raise', 3)[0] ?? usesFor(battle, 'raise')[0], { points: [at] });
    expect(kinds(battle)).toHaveLength(5);
    wearBetweenFights(battle, DAY - 10, rolls());
    const all = raised(battle).map(({ id }) => id);
    priest.used = {};
    const [use] = usesFor(battle, 'renew', 3);
    expect([use.asks, use.most]).toEqual(['ally', 4]);
    expect(mayDoAside(battle, priest, { key: use.key, targets: all })).toBe(false);
    const [more] = usesFor(battle, 'renew', 4);
    expect(more.most).toBe(6);
    const beats = cast(battle, use, { targets: all.slice(0, 4) });
    expect(beats).toContainEqual({
      is: 'works',
      who: 'a',
      name: 'animate-dead',
      wrought: { is: 'reasserted', many: 4 },
    });
    wearBetweenFights(battle, 10, rolls());
    expect(raised(battle).map(({ id }) => id)).toEqual(all.slice(0, 4));
    expect(fighterIn(battle, all[4]).side).toBe('foes');
    wearBetweenFights(battle, DAY - 11, rolls());
    expect(raised(battle)).toHaveLength(4);
  });

  it('are taken hold of again by one who sees to itself before it is too late, and not long before', () => {
    const battle = graveside({ edition, remains: [corpse('orc', 6, 5)] });
    const priest = fighterIn(battle, 'a');
    cast(battle, usesFor(battle, 'raise', 3)[0], { points: [cell(6, 5)] });
    const [zombie] = raised(battle);
    expect(tendingOf(battle, priest)).toBeNull();
    wearBetweenFights(battle, DAY - 300, rolls());
    const order = tendingOf(battle, priest);
    expect(order?.targets).toEqual([zombie.id]);
    expect(doAside(battle, priest, order!, rolls())).not.toBeNull();
    expect(zombie.effects.find(({ binds }) => binds)?.turns).toBe(DAY);
    expect(tendingOf(battle, priest)).toBeNull();
  });

  it('are made at night alone by the spell that makes ghouls, out of bodies and never out of bones', () => {
    const lie = [corpse('one', 6, 5), corpse('two', 4, 5), corpse('three', 5, 6), corpse('four', 5, 4)];
    const laid = { edition, spell: 'create-undead', slot: 6, remains: [bones('heap', 7, 5), ...lie] };
    const day = graveside(laid);
    day.isNight = false;
    expect(usesFor(day, 'raise')).toEqual([]);
    const night = graveside(laid);
    night.isNight = true;
    const [use] = usesFor(night, 'raise', 6);
    expect([use.form, use.most]).toEqual(['ghoul', 3]);
    const priest = fighterIn(night, 'a');
    expect(mayDoAside(night, priest, { key: use.key, points: [cell(7, 5)] })).toBe(false);
    cast(night, use, { points: lie.slice(0, 3).map(({ at }) => at) });
    expect(kinds(night)).toEqual(['ghoul', 'ghoul', 'ghoul']);
  });

  it('are more ghouls out of a higher slot, or ghasts, wights or mummies, as the caster likes', () => {
    const lie = [6, 7, 4, 3, 5, 5].map((col, nth) => corpse(`c${nth}`, col, nth === 5 ? 7 : nth === 4 ? 6 : 5));
    const battle = graveside({ edition, spell: 'create-undead', slot: 6, remains: lie });
    const most = (slot: number): Record<string, number> =>
      Object.fromEntries(usesFor(battle, 'raise', slot).map(({ form, most: count }) => [form, count]));
    expect(most(7)).toEqual({ ghoul: 4 });
    expect(most(8)).toEqual({ ghoul: 5, ghast: 2, wight: 2 });
    expect(most(9)).toEqual({ ghoul: 6, ghast: 3, wight: 3, mummy: 2 });
    const mummies = usesFor(battle, 'raise', 9).find(({ form }) => form === 'mummy');
    cast(battle, mummies, { points: [lie[0].at, lie[2].at] });
    expect(kinds(battle)).toEqual(['mummy', 'mummy']);
    fighterIn(battle, 'a').used = {};
    const [renews] = usesFor(battle, 'renew', 8);
    const priest = fighterIn(battle, 'a');
    const all = raised(battle).map(({ id }) => id);
    expect(mayDoAside(battle, priest, { key: renews.key, targets: all })).toBe(false);
    expect(mayDoAside(battle, priest, { key: usesFor(battle, 'renew', 9)[0].key, targets: all })).toBe(true);
  });

  it('are no more than there are black onyxes for, one of a price for each corpse', () => {
    const lie = [corpse('one', 6, 5), corpse('two', 4, 5), corpse('three', 5, 6)];
    const battle = graveside({ edition, spell: 'create-undead', slot: 6, remains: lie });
    battle.isNight = true;
    const most = (stones: number): number | undefined => {
      battle.goods = { 'material/black-onyx/150': stones };
      return usesFor(battle, 'raise', 6)[0]?.most;
    };
    expect([most(2), most(3), most(9)]).toEqual([2, 3, 3]);
    battle.goods = {};
    expect(usesFor(battle, 'raise', 6).some(({ isReady }) => isReady)).toBe(false);
  });

  it('are taken hold of again no more of a kind than of that kind at once, however many ghouls that would be', () => {
    const lie = [6, 4, 7].map((col, nth) => corpse(`c${nth}`, col, 5));
    const battle = graveside({ edition, spell: 'create-undead', slot: 6, remains: lie });
    const ghasts = usesFor(battle, 'raise', 9).find(({ form }) => form === 'ghast');
    cast(battle, ghasts, { points: lie.map(({ at }) => at) });
    const priest = fighterIn(battle, 'a');
    priest.used = {};
    const all = raised(battle).map(({ id }) => id);
    expect(all).toHaveLength(3);
    const [renews] = usesFor(battle, 'renew', 8);
    expect(renews.most).toBe(5);
    expect(mayDoAside(battle, priest, { key: renews.key, targets: all })).toBe(false);
    expect(mayDoAside(battle, priest, { key: renews.key, targets: all.slice(0, 2) })).toBe(true);
  });
});

describe('a wraith', () => {
  it.each(EDITIONS)(
    'has a specter rise out of the body of a foe just slain, which others may yet use, by %s',
    (edition) => {
      const battle = battleOf(
        [
          ['foe-wraith', rulesShelf(edition).monster('wraith'), 5, 5],
          ['a', dummy({ hp: 300 }), 15, 5],
        ],
        { edition }
      );
      const wraith = fighterIn(battle, 'foe-wraith');
      battle.round = 5;
      battle.remains = [{ ...corpse('late', 6, 5), diedOn: 4 }];
      battle.turn = wraith.id;
      const beats: Beat[] = [];
      for (let step = takeStep(battle, wraith, rolls()); step; step = takeStep(battle, wraith, rolls()))
        beats.push(...step);
      expect(beats.find(({ is }) => is === 'summon')).toMatchObject({ rises: { from: 'late', as: 'spirit' } });
      expect(battle.remains).toMatchObject([{ id: 'late', spiritless: true }]);
      battle.remains = [corpse('old', 6, 5)];
      expect(remainsAbout(battle)).toHaveLength(1);
    }
  );
});
