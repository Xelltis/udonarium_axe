import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { markRulesField } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { battleOf, castOf, keepBattle } from '@axe/domain/adventure/run-board';
import { type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunFight, type RunFight } from '@axe/domain/adventure/run-records';
import { jarredOf, pouchAsKept, pouchAsWorn } from '@axe/domain/adventure/run-souls';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { DOFF, GO_BACK, POSSESS } from '@axe/domain/rules5e/jar-bodies';
import { holdsSoul, isInJar, jarOf } from '@axe/domain/rules5e/magic-jar';
import { type Creature, modifierOf } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { dress } from '@axe/domain/rules5e/worn-in-shape';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { castJar, flits, jarCaster } from '@axe/testing/rules5e-jars';
import { ONE } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;

describe.each(EDITIONS)('a soul out of its body, kept and read again by the rules of %s', (edition) => {
  const ground = openGround(20, 20);
  const store = ObjectStore.instance;
  const brute = dummy({ hp: 30, scores: [18, 16, 14, 7, 8, 9] });
  const creatures: Record<string, Creature> = {
    caster: jarCaster(),
    foe: brute,
    friend: dummy({ hp: 50 }),
    left: dummy(),
  };
  const rules = {
    creatureOf: (key: object) => ('monster' in key ? creatures[key.monster as string] : undefined),
    spellOf: rulesShelf(edition).spellOf,
  };
  const pieces = () => store.getObjects<GameCharacter>(GameCharacter);

  afterEach(() => {
    [creatures['caster'], creatures['foe']] = [jarCaster(), brute];
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function piece(name: string, col: number, hp: number): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.location = { name: 'table', x: col * 50, y: 0 };
    made.rulesKey = writeRulesKey({ edition, monster: name });
    const field = DataElement.create('HP', hp, { type: 'numberResource', currentValue: `${hp}` });
    markRulesField(field, 'hp');
    made.detailDataElement!.appendChild(field);
    return made;
  }

  interface Kept {
    readonly run: DungeonRun;
    readonly battle: Battle;
    readonly fight: RunFight;
    readonly caster: string;
    readonly foe: string;
  }

  /** A fight on in which one has cast the spell, whose foe and friend are about, not kept yet. */
  function fought(): Kept {
    const [caster, foe, friend] = [piece('caster', 5, 41), piece('foe', 8, 30), piece('friend', 5, 50)];
    const marks = markForScenes([caster, foe, friend], pieces());
    const run = new DungeonRun('run');
    run.edition = edition;
    run.heroes = JSON.stringify([marks[0], marks[2]]);
    run.bands = JSON.stringify([{ id: '0', room: 1, mood: 'guard', pieces: [marks[1]] }]);
    run.initialize();
    const fight: RunFight = {
      ...{ bands: ['0'], order: marks, standing: [], who: marks[0], round: 1, nth: 0 },
      ...{ busy: false, ambush: false, sprung: false },
    };
    run.fight = JSON.stringify(fight);
    const battle = battleOf(run, castOf(run, pieces(), ground.grid, rules), ground, rules, 1);
    battle.goods = { 'material/ornate-vessel/500': 1 };
    castJar(battle, fighterIn(battle, marks[0]));
    return { run, battle, fight, caster: marks[0], foe: marks[1] };
  }

  /** What was kept of a fight, read again, with the body left behind stood where the soul left it. */
  function again({ run, battle, fight, caster }: Kept): Battle {
    const { outside, at } = fighterIn(battle, caster);
    if (outside && !pieces().some(({ sceneKey }) => sceneKey === outside.left)) {
      const left = piece('caster', at % 20, fighterIn(battle, outside.left).hp);
      left.sceneKey = outside.left;
      run.allies = JSON.stringify([outside.left]);
    }
    keepBattle(run, battle, { ...fight, order: battle.fighters.map(({ id }) => id) });
    return battleOf(run, castOf(run, pieces(), ground.grid, rules), ground, rules, 1);
  }

  const told = ({ creature, outside, leftBy, gone }: Fighter) => ({ creature, outside, leftBy, gone });

  it('is in the container still, with what it does there, and its body is what it was', () => {
    const at = fought();
    const before = told(fighterIn(at.battle, at.caster));
    const read = again(at);
    const soul = fighterIn(read, at.caster);
    expect(told(soul)).toEqual(before);
    expect([isInJar(soul), soul.unhoused, holdsSoul(read, soul)]).toEqual([true, creatures['caster'], true]);
    expect(jarOf(read, soul)?.jar?.hp).toBe(5);
    expect(fighterIn(read, soul.outside!.left)).toMatchObject({ leftBy: at.caster, creature: creatures['caster'] });
    expect(settleStanding(read, rolls())).toEqual([]);
  });

  it('is in the body of another still, and is what it was there', () => {
    creatures['foe'] = { ...creatures['foe'], size: 'large' };
    const at = fought();
    flits(at.battle, fighterIn(at.battle, at.caster), POSSESS, [at.foe], ONE);
    const before = told(fighterIn(at.battle, at.caster));
    const read = again(at);
    const [soul, foe] = [at.caster, at.foe].map((id) => fighterIn(read, id));
    expect(told(soul)).toEqual(before);
    expect(soul.creature.scores).toEqual([18, 16, 14, 17, 13, 11]);
    expect([soul.span, foe.span]).toEqual([2, 1]);
    expect([foe.unhoused, foe.gone, foe.side]).toEqual([creatures['foe'], true, 'foes']);
    expect(settleStanding(read, rolls())).toEqual([]);
    expect(jarredOf(at.run)).toEqual(new Set([at.foe]));
  });

  /** A soul no calling of which has taught it armour, in the body of an adventurer in plate, which it has got out of. */
  function doffed(): Kept {
    creatures['caster'] = { ...jarCaster(), id: 'wizard', trainedIn: {} };
    creatures['foe'] = { ...creatures['foe'], origin: { people: 'hill-dwarf', past: 'own' }, wears: 'plate', ac: 18 };
    const at = fought();
    const housed = fighterIn(at.battle, at.caster);
    flits(at.battle, housed, POSSESS, [at.foe], ONE);
    expect([housed.creature.ac, housed.creature.actions?.some(({ name }) => name === DOFF)]).toEqual([18, true]);
    housed.outside = { ...housed.outside!, doffed: true };
    return at;
  }

  it('has got out of the armour it had got out of', () => {
    const at = doffed();
    const { outside, creature } = fighterIn(again(at), at.caster);
    const bare = 10 + modifierOf(creature.scores[1]);
    expect([outside?.doffed, creature.ac, creature.actions?.some(({ name }) => name === DOFF)]).toEqual([
      ...[true, bare],
      false,
    ]);
  });

  it('is hampered by no armour that body had off already', () => {
    creatures['caster'] = { ...jarCaster(), id: 'wizard', trainedIn: {} };
    creatures['foe'] = { ...creatures['foe'], origin: { people: 'hill-dwarf', past: 'own' }, wears: 'plate', ac: 18 };
    const at = fought();
    fighterIn(at.battle, at.foe).unclad = 600;
    flits(at.battle, fighterIn(at.battle, at.caster), POSSESS, [at.foe], ONE);
    const { creature, unclad } = fighterIn(again(at), at.caster);
    expect([unclad, creature.wears, creature.actions?.some(({ name }) => name === DOFF)]).toEqual([
      ...[600, undefined],
      false,
    ]);
  });

  it('leaves that for whoever’s armour it is to put on again', () => {
    const at = doffed();
    flits(at.battle, fighterIn(at.battle, at.caster), GO_BACK, []);
    const read = again(at);
    const foe = fighterIn(read, at.foe);
    expect([foe.unclad, foe.unworn, foe.creature.ac, foe.creature.wears]).toEqual([600, ['armour'], 13, undefined]);
    dress(foe);
    const { creature } = fighterIn(again({ ...at, battle: read }), at.foe);
    expect([creature.ac, creature.wears]).toEqual([18, 'plate']);
  });

  it('has on it what the body it is in does, and the body it left what it put on itself', () => {
    const at = fought();
    flits(at.battle, fighterIn(at.battle, at.caster), POSSESS, [at.foe], ONE);
    const { left } = fighterIn(at.battle, at.caster).outside!;
    const worn = { [at.caster]: ['cloak-of-protection'], [at.foe]: ['ring-of-protection', 'bracers-of-defense'] };
    const attuned = { [at.caster]: ['cloak-of-protection', 'bracers-of-defense'], [at.foe]: ['ring-of-protection'] };
    at.run.pouch = writeRunPouch({ gold: 0, items: {}, worn, attuned });
    const read = again(at);
    expect(fighterIn(read, left).creature.gear).toEqual(['cloak-of-protection']);
    expect(fighterIn(read, at.caster).creature.gear).toEqual(['bracers-of-defense']);
    expect(fighterIn(read, at.foe).unhoused?.gear).toEqual(['ring-of-protection']);
  });

  it('is itself again where what was left of it, or whose body it was in, is there no more', () => {
    const at = fought();
    flits(at.battle, fighterIn(at.battle, at.caster), POSSESS, [at.foe], ONE);
    const read = again(at);
    read.fighters = read.fighters.filter(({ id }) => id !== at.foe);
    settleStanding(read, rolls());
    const soul = fighterIn(read, at.caster);
    expect([soul.outside, soul.dead, soul.creature.scores]).toEqual([undefined, undefined, [8, 14, 12, 17, 13, 11]]);
  });

  it('is told by what is kept of each, and of nobody else', () => {
    const at = fought();
    again(at);
    const kept = readFightersKept(at.run.fighters);
    expect(kept[at.caster].outside?.left).toBeDefined();
    expect(kept[at.foe]?.outside).toBeUndefined();
    expect(readRunFight(at.run.fight)?.standing).toMatchObject([{ spell: 'magic-jar', from: at.caster }]);
  });
});

describe('what the party wears while souls of it are out of their bodies', () => {
  const pouch: RunPouch = {
    ...{ gold: 3, items: { torch: 2 } },
    worn: { soul: ['a'], host: ['b'], other: ['c'] },
    attuned: { soul: ['a'] },
  };

  it('is told of whoever has it on them now, and kept by whoever’s body it is on', () => {
    const souls = { soul: { outside: { left: 'left', host: 'host' } }, host: {}, other: {}, left: {} };
    const now = pouchAsWorn(pouch, souls);
    expect(now).toEqual({ ...pouch, worn: { soul: ['b'], left: ['a'], other: ['c'] } });
    expect(pouchAsKept(now, souls)).toEqual(pouch);
    const more = { ...now, worn: { ...now.worn, soul: ['b', 'd'] } };
    expect(pouchAsKept(more, souls).worn).toEqual({ soul: ['a'], host: ['b', 'd'], other: ['c'] });
  });

  it('is on nobody in a container', () => {
    const souls = { soul: { outside: { left: 'left' } }, host: {} };
    expect(pouchAsWorn(pouch, souls).worn).toEqual({ left: ['a'], host: ['b'], other: ['c'] });
    expect(pouchAsWorn(pouch, { soul: {}, host: {} })).toBe(pouch);
  });
});
