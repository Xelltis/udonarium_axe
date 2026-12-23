import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, freshTurn, isIndifferentTo } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { canSee, hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { asFound } from '@axe/domain/rules5e/item-charges';
import { itemBehind, placeOf, withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { spellsIn } from '@axe/domain/rules5e/spells-in-things';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { sendOffAtDawn } from '@axe/domain/rules5e/summons';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { wonderOf, wondersOf, type WonderTable } from '@axe/domain/rules5e/wonder-tables';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

const hero = (gear: string[], edition: RulesEdition, role: AdventurerRole): Creature => {
  const { spells } = rulesShelf(edition);
  return withGear(
    adventurerOf(role, 9, edition, { spells, seed: 'vessels', clothes: { shield: false } }),
    gear,
    edition
  );
};

interface Set {
  readonly gear?: string[];
  readonly pouch?: Record<string, number>;
  readonly foe?: Partial<Creature>;
  readonly at?: number;
  readonly role?: AdventurerRole;
}

function fight(edition: RulesEdition, { gear = [], pouch, foe, at = 8, role = 'fighter' }: Set) {
  const battle: Battle = battleOf(
    [
      ['me', hero(gear, edition, role), 5, 5],
      ['foe', dummy({ hp: 300, ...foe }), at, 5],
      ['friend', dummy({ hp: 300 }), 5, 7],
    ],
    { edition }
  );
  if (pouch) battle.pouch = { ...pouch };
  const [me, other, friend] = ['me', 'foe', 'friend'].map((id) => fighterIn(battle, id));
  if (gear.length > 0) me.grip = gear.filter((id) => placeOf(itemBehind(id)!) === 'hand');
  return { battle, me, foe: other, friend };
}

function keyOf(battle: Battle, me: Fighter, name: RegExp): string {
  battle.turn = me.id;
  const all = handUsesOf(battle, me);
  const found = all.find(({ key, isReady }) => isReady && name.test(key)) ?? all.find(({ key }) => name.test(key));
  if (!found) throw new Error(`no ${name}: ${all.map(({ key }) => key).join(' ')}`);
  return found.key;
}

/** A cell with room about it for something large to come up in, a little off. */
const openBy = ({ ground }: Battle, { at }: Fighter): number => at + 3 * ground.grid.cols + 2;

type Dice = Parameters<typeof rolls>;

/** Has somebody do something in a turn of their own, at whom or where it is told. */
function does(battle: Battle, who: Fighter, name: RegExp, on: string[] | number, ...dice: Dice): Beat[] {
  battle.turn = who.id;
  who.spent = freshTurn();
  return doesAlso(battle, who, name, on, ...dice);
}

function doesAlso(battle: Battle, who: Fighter, name: RegExp, on: string[] | number, ...dice: Dice): Beat[] {
  const key = keyOf(battle, who, name);
  const aim = typeof on === 'number' ? { targets: [], at: on } : { targets: on };
  const beats = doByHand(battle, who, { key, ...aim }, rolls(...dice));
  if (!beats) throw new Error(`${key} cannot be done`);
  return beats;
}

describe.each(EDITIONS)('what is scattered out of the pouch, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('dust of disappearance hides all about whoever throws it for as long, till each strikes', () => {
    const { battle, me, foe, friend } = fight(edition, { pouch: { 'dust-of-disappearance': 1 } });
    does(battle, me, /dust-of-disappearance/, [], [2, 4], [3, 4]);
    expect([me, foe, friend].map((one) => hasCondition(one, 'invisible'))).toEqual([true, false, true]);
    expect(me.effects.find(({ name }) => name === 'dust-of-disappearance')?.turns).toBe(50);
    expect(battle.pouch).toEqual({});
    foe.at = me.at + 1;
    does(battle, me, /blow\/Longsword/, ['foe']);
    expect([me, friend].map((one) => hasCondition(one, 'invisible'))).toEqual([false, true]);
  });

  it('dust of sneezing and choking takes hold of its thrower too', () => {
    const { battle, me, foe } = fight(edition, { pouch: { 'dust-of-sneezing-and-choking': 1 }, role: 'rogue' });
    does(battle, me, /dust-of-sneezing/, [], [1, 20], [1, 20], [1, 20], [1, 20]);
    expect([me, foe].map((one) => hasCondition(one, 'incapacitated'))).toEqual([true, true]);
    expect(boonsOf(foe).some(({ airless }) => airless)).toBe(true);
  });

  it('a feather turns into a whip, that strikes on for a bonus action from where it hovers', () => {
    const { battle, me, foe } = fight(edition, { pouch: { 'feather-token-whip': 1 } });
    does(battle, me, /feather-token-whip/, me.at + 2);
    expect([foe.hp, battle.standing.map(({ spell }) => spell)]).toEqual([300, ['feather-token-whip']]);
    const beats = doesAlso(battle, me, /bonus\/standing\/feather-token-whip/, ['foe'], [15, 20], [4, 6]);
    expect(dealtTo(beats, 'foe')).toEqual({ force: 9 });
  });

  it('dust of dryness harms what is of water alone', () => {
    const met = (id: string) => fight(edition, { pouch: { 'dust-of-dryness': 3 }, foe: { id }, at: 6 });
    const { battle, me, foe } = met('water-elemental');
    does(
      battle,
      me,
      /dust-of-dryness/,
      ['foe'],
      ...Array.from({ length: 10 }, (): [number, number] => [5, 6]),
      [1, 20]
    );
    expect([300 - foe.hp, battle.pouch]).toEqual([50, { 'dust-of-dryness': 2 }]);
    const dry = met('goblin');
    const key = keyOf(dry.battle, dry.me, /dust-of-dryness/);
    expect(doByHand(dry.battle, dry.me, { key, targets: ['foe'] }, rolls())?.some(({ is }) => is === 'hurt')).not.toBe(
      true
    );
  });

  it('a bead of nourishment feeds one for a day', () => {
    if (isOlder) return;
    const { battle, me } = fight(edition, { pouch: { 'bead-of-nourishment': 1 } });
    battle.leisure = true;
    const beats = does(battle, me, /bead-of-nourishment/, []);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'works', wrought: { is: 'fed', food: 1, gallons: 1 } }));
  });
});

describe.each(EDITIONS)('what is opened, blown and held up, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('a bottle lets out smoke that spreads by the minute, and lies there a while once it is stopped', () => {
    const { battle, me } = fight(edition, { gear: ['eversmoking-bottle'] });
    does(battle, me, /eversmoking-bottle/, []);
    const [smoke] = battle.standing;
    const wide = cellsOfStanding(battle, smoke).size;
    for (let round = 0; round < 10; round++) endTurn(battle, me, rolls());
    expect([smoke.spread, cellsOfStanding(battle, smoke).size > wide]).toEqual([10, true]);
    does(battle, me, /dismiss\/eversmoking|eversmoking-bottle:smoke$/, []);
    expect([smoke.settled, smoke.turns, battle.standing.length]).toEqual([true, 100, 1]);
  });

  it('a decanter gushes at one creature, knocking it down', () => {
    const { battle, me, foe } = fight(edition, { gear: ['decanter-of-endless-water'] });
    does(battle, me, /decanter-of-endless-water:geyser/, isOlder ? [] : ['foe'], [3, 4], [1, 20]);
    if (isOlder) doesAlso(battle, me, /decanter-of-endless-water:aimed/, ['foe'], [3, 4], [1, 20]);
    expect([300 - foe.hp, hasCondition(foe, 'prone')]).toEqual([3, true]);
  });

  it('a horn blasts all in a cone, and breaks in the hands of whoever blows it a time in five', () => {
    const blown = (face: number) => {
      const met = fight(edition, { gear: ['horn-of-blasting'] });
      const [mine, theirs] = [met.me.hp, met.foe.hp];
      const five = Array.from({ length: 5 }, (): [number, number] => [2, isOlder ? 6 : 8]);
      const beats = does(met.battle, met.me, /horn-of-blasting/, met.me.at + 1, ...five, [1, 20], [face, 100]);
      return { ...met, beats, mine: mine - met.me.hp, theirs: theirs - met.foe.hp };
    };
    const whole = blown(21);
    expect([whole.theirs, whole.mine, hasCondition(whole.foe, 'deafened')]).toEqual([10, 0, true]);
    const broken = blown(20);
    expect([broken.mine > 0, broken.me.creature.gear]).toEqual([true, []]);
  });

  it('a gem of brightness shines, blinds one with a beam, and flares for five charges', () => {
    const gem = 'gem-of-brightness';
    const { battle, me, foe } = fight(edition, { gear: [gem] });
    does(battle, me, /gem-of-brightness:light/, []);
    expect(me.effects.some(({ boon }) => boon?.sheds)).toBe(true);
    does(battle, me, /gem-of-brightness:beam/, ['foe'], [1, 20]);
    expect([hasCondition(foe, 'blinded'), me.used[gem]]).toEqual([true, 1]);
    does(battle, me, /gem-of-brightness:flare/, me.at + 1, [1, 20]);
    expect(me.used[gem]).toBe(6);
  });

  it('a lantern of revealing shows what is invisible in its bright light, unless its hood is down', () => {
    const { battle, me, foe, friend } = fight(edition, { gear: ['lantern-of-revealing'] });
    battle.goods = { oil: 1 };
    foe.effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
    expect(canSee(battle, friend, foe)).toBe(false);
    does(battle, me, /lantern-of-revealing/, []);
    expect([canSee(battle, friend, foe), battle.goods]).toEqual([true, {}]);
    does(battle, me, /lantern-of-revealing:hood/, []);
    expect(canSee(battle, friend, foe)).toBe(false);
  });

  it('a wind fan is safe but once a day', () => {
    const { battle, me } = fight(edition, { gear: ['wind-fan'] });
    const waves = (...dice: Dice) => does(battle, me, /gust-of-wind/, me.at + 1, ...dice);
    expect(waves().some(({ is }) => is === 'risks')).toBe(false);
    battle.standing = [];
    expect(waves([21, 100])).toContainEqual({ is: 'risks', who: 'me', name: 'wind-fan', face: 21, chance: 20 });
    battle.standing = [];
    const torn = waves([40, 100]);
    expect([torn.some(({ is }) => is === 'broken'), battle.standing, me.creature.gear]).toEqual([true, [], []]);
  });

  it('a candle of invocation has all it is for do everything the better, and lends its slots to the devout', () => {
    const { battle, me } = fight(edition, { gear: ['candle-of-invocation'], role: 'cleric' });
    does(battle, me, /candle-of-invocation/, []);
    expect(boonsOf(me).some(({ attacksWell }) => attacksWell === true)).toBe(true);
    me.used = { ...me.used, 'slot:1': 9 };
    const free = handUsesOf(battle, me).filter(({ rod }) => rod === 'candle-of-invocation');
    expect([free.length > 0, new Set(free.map(({ slot }) => slot))]).toEqual([true, new Set([1])]);
  });

  it('pipes of the sewers call rats, and sway them as they are played', () => {
    const { battle, me } = fight(edition, { gear: ['pipes-of-the-sewers'] });
    const rat = fighterIn(battle, 'foe');
    rat.creature = { ...rat.creature, id: 'giant-rat' };
    expect(isIndifferentTo(rat, me)).toBe(true);
    does(battle, me, /pipes-of-the-sewers:play/, []);
    doesAlso(battle, me, /pipes-of-the-sewers:rats/, me.at + 2);
    const swarm = battle.fighters.find(({ creature }) => creature.id === 'swarm-of-rats')!;
    does(battle, me, /pipes-of-the-sewers:play/, [], ...(isOlder ? [[20, 20] as const] : []), [1, 20]);
    expect([hasCondition(swarm, 'charmed'), swarm.idle, me.used['pipes-of-the-sewers']]).toEqual([true, undefined, 1]);
  });

  it('a talisman opens the ground under whoever is against what it stands for', () => {
    const { battle, me, foe } = fight(edition, {
      gear: ['talisman-of-pure-good'],
      foe: { alignment: 'chaotic evil', type: 'fiend' },
      role: 'cleric',
    });
    me.creature = { ...me.creature, alignment: 'lawful good' };
    does(battle, me, /talisman-of-pure-good/, ['foe'], [1, 20], [1, 20]);
    expect([foe.dead, me.used['talisman-of-pure-good']]).toEqual([true, 1]);
  });
});

describe('a wand of wonder', () => {
  const entries = ({ entries: all }: WonderTable): WonderTable['entries'][number][] =>
    all.flatMap((one) => [one, ...(one.again ? entries(one.again) : [])]);

  it.each(EDITIONS)('has a table that is whole, all it casts being there (%s)', (edition) => {
    const { spells } = rulesShelf(edition);
    for (const by of ['wand', 'hat', 'beans'] as const) {
      if (by === 'hat' && edition === '5.1') continue;
      const table = wondersOf(by, edition);
      const whole = (one: WonderTable): void => {
        expect(one.entries.at(-1)?.upTo).toBe(one.sides);
        expect(one.entries.map(({ upTo }) => upTo)).toEqual(
          [...one.entries.map(({ upTo }) => upTo)].sort((a, b) => a - b)
        );
      };
      whole(table);
      for (const entry of entries(table)) {
        if (entry.again) whole(entry.again);
        for (const known of [entry.casts, entry.otherwise]) {
          if (!known) continue;
          const found = wonderOf(known.spell, edition) ?? spells.find(({ id }) => id === known.spell);
          expect([known.spell, found !== undefined]).toEqual([known.spell, true]);
        }
      }
    }
  });

  it('throws a fireball at the place on some faces, and stuns whoever holds it on others', () => {
    const waved = (face: number, ...dice: Dice) => {
      const met = fight('5.1', { gear: ['wand-of-wonder'], role: 'wizard', foe: { hp: 300 } });
      const beats = does(met.battle, met.me, /wand-of-wonder/, met.foe.at, [face, 100], ...dice);
      return { ...met, beats };
    };
    const burnt = waved(75);
    expect(burnt.beats).toContainEqual({
      is: 'wonder',
      who: 'me',
      name: 'wand-of-wonder',
      sides: 100,
      face: 75,
      came: 'fireball',
    });
    expect(burnt.foe.hp).toBeLessThan(300);
    expect([hasCondition(waved(12).me, 'stunned'), waved(60).beats.some(({ is }) => is === 'wonder')]).toEqual([
      true,
      true,
    ]);
    const gems = waved(89, [3, 4]);
    expect([gems.me.used['wand-of-wonder'], 300 - gems.foe.hp]).toEqual([1, 30]);
    expect(hasCondition(waved(99, [1, 20]).foe, 'petrified')).toBe(true);
  });
});

describe.each(EDITIONS)('what calls creatures up and shuts them in, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const comeBy = ({ fighters }: Battle): Fighter[] => fighters.filter(({ calledBy }) => calledBy === 'me');

  it('a bag of tricks turns up one of eight creatures by a die, three a day', () => {
    const { battle, me } = fight(edition, { gear: ['gray-bag-of-tricks'] });
    does(battle, me, /gray-bag-of-tricks/, openBy(battle, me), [7, 8]);
    expect(comeBy(battle).map(({ creature }) => creature.id)).toEqual(['dire-wolf']);
    expect(me.used['gray-bag-of-tricks']).toBe(1);
    sendOffAtDawn(battle);
    expect(comeBy(battle).filter(({ dead }) => !dead)).toEqual([]);
  });

  it('a goat of traveling stays an hour for each charge', () => {
    const { battle, me } = fight(edition, { gear: ['figurine-of-the-goat-of-traveling'] });
    const key = /figurine-of-the-goat-of-traveling\/0\*3/;
    does(battle, me, key, openBy(battle, me));
    const [goat] = comeBy(battle);
    expect([goat.creature.id, goat.effects[0].turns, me.used['figurine-of-the-goat-of-traveling']]).toEqual([
      'riding-horse',
      1800,
      3,
    ]);
  });

  it('an ebony fly is a mount that flies', () => {
    const { battle, me } = fight(edition, { gear: ['figurine-of-the-ebony-fly'] });
    does(battle, me, /ebony-fly/, openBy(battle, me));
    expect(comeBy(battle)[0].creature.speed.fly).toBe(60);
  });

  it('an iron flask shuts in one creature of another plane, and lets it out to serve', () => {
    const { battle, me, foe } = fight(edition, { gear: ['iron-flask'], foe: { type: 'fiend', id: 'quasit' } });
    does(battle, me, /iron-flask:traps/, ['foe'], [1, 20]);
    expect([foe.gone, me.used['iron-flask'], spellsIn(me, 'iron-flask').length]).toEqual([true, 1, 1]);
    battle.turn = 'me';
    me.spent = freshTurn();
    expect(handUsesOf(battle, me).some(({ key, isReady }) => isReady && key.includes('iron-flask:traps'))).toBe(false);
    does(battle, me, /iron-flask-out\/quasit/, me.at + 2);
    const [quasit] = comeBy(battle);
    expect([quasit.creature.id, me.used['iron-flask'] ?? 0]).toEqual(['quasit', 0]);
    const modeAgainst = (name: string) => saveOddsOf(battle, quasit, 'wis', { name, by: 'me' }).mode;
    expect([modeAgainst('iron-flask:traps'), modeAgainst('fear')]).toEqual(['advantage', 'plain']);
  });

  it('an iron flask may be found with somebody in it by the older book alone', () => {
    const found = (face: number) => asFound('iron-flask', edition, rolls([face, 100]));
    expect(found(50)).toBeUndefined();
    expect(found(96)?.['iron-flask']?.spells?.[0].known.spell).toBe(isOlder ? 'iron-flask-out/solar' : undefined);
  });

  it('a mirror of life trapping takes in whoever sees itself in it, till they are let out', () => {
    const { battle, me, foe } = fight(edition, { gear: ['mirror-of-life-trapping'] });
    does(battle, me, /mirror-of-life-trapping\//, me.at + 1, [1, 20], [20, 20], [20, 20]);
    expect([foe.gone, me.gone]).toEqual([true, undefined]);
    does(battle, me, /mirror-of-life-trapping:frees/, []);
    expect(foe.gone === true).toBe(false);
  });

  it('the efreeti in a bottle does as the die thrown for it has it, each time that is opened', () => {
    const opened = (left: number) => {
      const met = fight(edition, { gear: ['efreeti-bottle'] });
      const sides = isOlder ? 100 : 10;
      met.me.used['efreeti-bottle:nature'] = sides - left;
      return { ...met, beats: does(met.battle, met.me, /efreeti-bottle/, []) };
    };
    const [attacks, serves, wishes] = [isOlder ? 10 : 1, isOlder ? 90 : 9, isOlder ? 100 : 10].map(opened);
    const sideOf = ({ battle }: { battle: Battle }) => battle.fighters.at(-1)!.side;
    expect([attacks, serves, wishes].map(sideOf)).toEqual(['foes', 'party', 'party']);
    expect([attacks, serves, wishes].map(({ me }) => me.creature.gear)).toEqual([[], ['efreeti-bottle'], []]);
    wishes.battle.leisure = true;
    wishes.me.spent = freshTurn();
    expect(handUsesOf(wishes.battle, wishes.me).some(({ name }) => name === 'wish')).toBe(true);
    const { battle, me } = serves;
    me.used['efreeti-bottle:openings'] = 3;
    me.used['efreeti-bottle'] = 0;
    expect(does(battle, me, /efreeti-bottle/, [])).toContainEqual(expect.objectContaining({ came: 'escapes' }));
    expect(me.creature.gear).toEqual([]);
  });
});
