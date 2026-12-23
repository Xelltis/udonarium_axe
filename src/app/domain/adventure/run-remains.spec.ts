import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { bonesOfTable, carcassesOf, keepCarcasses, keepWakings, remainsOf } from '@axe/domain/adventure/run-remains';
import { GameCharacter } from '@axe/domain/character/game-character';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { mapModelOf } from '@axe/testing/map-models';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const { grid } = openGround(20, 20);
const store = ObjectStore.instance;
const { monsters, spellOf } = rulesShelf('5.2.1');
const rules = {
  creatureOf: (key: object) => ('monster' in key ? monsters.find(({ id }) => id === key.monster) : undefined),
  spellOf,
  monsters,
};

afterEach(() => {
  for (const object of store.getObjects()) store.remove(object);
  store.clearDeleteHistory();
});

describe('what is left of the dead on a floor', () => {
  const everybody = () => store.getObjects<GameCharacter>(GameCharacter);

  function fallen(monster: string, col: number, row: number, location = 'graveyard'): GameCharacter {
    const made = GameCharacter.create(monster, 1, '');
    made.location = { name: 'table', x: col * 50, y: row * 50 };
    made.rulesKey = writeRulesKey({ edition: '5.2.1', monster });
    if (location !== 'table') made.setLocation(location);
    return made;
  }

  function runOf(foes: GameCharacter[], kept: Record<string, object>, fight?: object): DungeonRun {
    const run = new DungeonRun('run');
    run.edition = '5.2.1';
    const marks = markForScenes(foes, everybody());
    run.bands = JSON.stringify([{ id: '0', room: 1, mood: 'guard', pieces: marks }]);
    run.fighters = JSON.stringify(Object.fromEntries(foes.map((one) => [one.sceneKey, kept[one.name] ?? {}])));
    if (fight) run.fight = JSON.stringify(fight);
    run.initialize();
    return run;
  }

  it('is a body of the folk and the bones of a skeleton where each fell, with the languages it knew, of those put away', () => {
    const foes = [
      fallen('bandit', 3, 4),
      fallen('skeleton', 5, 4),
      fallen('wolf', 7, 4),
      fallen('cultist', 9, 4, 'table'),
    ];
    const run = runOf(foes, {
      bandit: { dead: true },
      skeleton: { dead: true },
      wolf: { dead: true },
      cultist: { dead: true },
    });
    expect(remainsOf(run, everybody(), grid, rules)).toEqual([
      { id: foes[0].sceneKey, at: 83, span: 1, of: 'corpse', tongues: ['common', 'thieves-cant'] },
      { id: foes[1].sceneKey, at: 85, span: 1, of: 'bones', hadRisen: true, tongues: ['common'] },
    ]);
  });

  it('is a carcass of any foe put away with its body, which keeps whether its poison was drawn', () => {
    const foes = [fallen('giant-scorpion', 3, 4), fallen('wyvern', 5, 4), fallen('giant-spider', 7, 4)];
    const run = runOf(foes, {
      'giant-scorpion': { dead: true },
      wyvern: { dead: true, venomDrawn: ['hero'] },
      'giant-spider': { dead: true, dust: true },
    });
    const carcasses = carcassesOf(run, everybody(), rules);
    expect(carcasses.map(({ id, creature, venomDrawn }) => [id, creature.id, venomDrawn])).toEqual([
      [foes[0].sceneKey, 'giant-scorpion', undefined],
      [foes[1].sceneKey, 'wyvern', ['hero']],
    ]);
    carcasses[0].venomDrawn = true;
    keepCarcasses(run, carcasses);
    expect(carcassesOf(run, everybody(), rules).map(({ venomDrawn }) => venomDrawn)).toEqual([true, ['hero']]);
  });

  it('is nothing of one turned to dust, off the plane, kept from rising, or whose body has risen already', () => {
    const lies: Record<string, object> = {
      bandit: { dead: true, dust: true },
      cultist: { dead: true, gone: true },
      commoner: { dead: true, risen: 'body' },
      guard: { dead: true, effects: [{ name: 'gentle-repose', from: 'x', boon: { reposes: true } }] },
      scout: { dead: true, risen: 'spirit' },
      noble: {},
    };
    const foes = Object.keys(lies).map((name, nth) => fallen(name, nth, 1));
    const those = remainsOf(runOf(foes, lies), everybody(), grid, rules);
    expect(those.map(({ id, spiritless }) => [foes.find((one) => one.sceneKey === id)?.name, spiritless])).toEqual([
      ['scout', true],
    ]);
  });

  it('tells when one died of those of the fight going on alone', () => {
    const lies = { bandit: { dead: true, diedOn: 2 } };
    const fight = (band: string) => ({ bands: [band], order: ['x'], round: 3, who: '' });
    const of = (band: string) => {
      const foe = fallen('bandit', 3, 4);
      const [one] = remainsOf(runOf([foe], lies, fight(band)), [foe], grid, rules);
      return one.diedOn;
    };
    expect([of('0'), of('1')]).toEqual([2, undefined]);
  });

  it('is of those as well who went with the party, once they are dead', () => {
    const [foe, friend] = [fallen('bandit', 3, 4), fallen('zombie', 6, 4)];
    const run = runOf([foe], { bandit: { dead: true } });
    const [mark] = markForScenes([friend], everybody());
    run.allies = JSON.stringify([mark]);
    run.fighters = JSON.stringify({ ...readFightersKept(run.fighters), [mark]: { dead: true } });
    expect(remainsOf(run, everybody(), grid, rules).map(({ id, hadRisen }) => [id, hadRisen])).toEqual([
      [foe.sceneKey, undefined],
      [mark, true],
    ]);
  });

  it('is one of no folk as well that comes back to life by itself', () => {
    const waking = { as: 'spirit-naga', by: 'x', name: 'Fiendish Restoration', after: 60, isItself: true };
    const [naga, wolf] = [fallen('spirit-naga', 3, 4), fallen('wolf', 9, 4)];
    const run = runOf([naga, wolf], { 'spirit-naga': { dead: true, waking }, wolf: { dead: true } });
    expect(remainsOf(run, everybody(), grid, rules)).toEqual([
      { id: naga.sceneKey, at: 83, span: 2, of: 'itself', waking },
    ]);
  });

  it('carries on the time till one rises by itself, and writes down what of it is left', () => {
    const waking = { as: 'zombie', by: 'w', name: 'Life Drain', after: 86400 };
    const foe = fallen('bandit', 3, 4);
    const run = runOf([foe], { bandit: { dead: true, waking } });
    const remains = remainsOf(run, everybody(), grid, rules);
    expect(remains[0].waking).toEqual(waking);
    remains[0].waking!.after = 60;
    keepWakings(run, remains);
    expect(readFightersKept(run.fighters)[foe.sceneKey]).toMatchObject({ dead: true, waking: { after: 60 } });
  });
});

describe('the bones that lie on a table', () => {
  it('are the heaps and the skeletons, known by the pictures they are drawn with, and nothing else', () => {
    const board = cellGridOf(20, 20, 50, GridType.SQUARE);
    const stands = (model: string, col: number): Terrain => {
      const made = Terrain.create(model, 1, 1, 1, '', '');
      made.location = { name: 'table', x: col * 50, y: 100 };
      made.modelIdentifier = mapModelOf(model);
      return made;
    };
    const all = ['prop_boneHeap', 'prop_skeleton', 'prop_barrel'].map((model, nth) => stands(model, nth * 2));
    expect(bonesOfTable(board, all)).toEqual([
      { id: all[0].identifier, at: 40, span: 1, of: 'bones' },
      { id: all[1].identifier, at: 42, span: 1, of: 'bones' },
    ]);
    all[0].location = { ...all[0].location, surface: 'north-wall' };
    expect(bonesOfTable(board, all).map(({ id }) => id)).toEqual([all[1].identifier]);
  });
});
