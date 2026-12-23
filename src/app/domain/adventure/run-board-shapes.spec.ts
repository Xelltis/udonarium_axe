import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { markRulesField, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { castOf, escapedOf, keepFighters, keepResting, type RunCast } from '@axe/domain/adventure/run-board';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { changeInto } from '@axe/domain/rules5e/changing';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { hurt } from '@axe/domain/rules5e/harm';
import { isPossessed } from '@axe/domain/rules5e/possessing';
import { type ShapedBy, shapeInto } from '@axe/domain/rules5e/shapes';
import { turnedThingOf } from '@axe/domain/rules5e/turned-things';
import { dress, shed } from '@axe/domain/rules5e/worn-in-shape';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { battleOf, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

describe('run-board, of what a monster has become', () => {
  const { grid } = openGround(20, 20);
  const store = ObjectStore.instance;
  const shelf = rulesShelf('5.2.1');
  const rules = {
    creatureOf: (key: object) => ('monster' in key ? shelf.monster(`${key.monster}`) : undefined),
    spellOf: shelf.spellOf,
    monsters: shelf.monsters,
  };

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function piece(name: string, col: number, monster: string, hp: number): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.location = { name: 'table', x: col * 50, y: 200 };
    made.rulesKey = writeRulesKey({ edition: '5.2.1', monster });
    const field = DataElement.create('HP', hp, { type: 'numberResource', currentValue: `${hp}` });
    markRulesField(field, 'hp');
    made.detailDataElement!.appendChild(field);
    return made;
  }

  const everybody = () => store.getObjects<GameCharacter>(GameCharacter);

  function runOf(heroes: GameCharacter[], foes: GameCharacter[]): DungeonRun {
    const run = new DungeonRun('run');
    run.edition = '5.2.1';
    run.heroes = JSON.stringify(markForScenes(heroes, everybody()));
    run.bands = JSON.stringify([{ id: '0', room: 1, mood: 'guard', pieces: markForScenes(foes, everybody()) }]);
    run.initialize();
    return run;
  }

  const read = (run: DungeonRun): RunCast[] => castOf(run, everybody(), grid, rules);
  const readOne = (run: DungeonRun, one: GameCharacter) => read(run).find(({ piece }) => piece === one)!.fighter;
  const fightOf = () => ({ ...battleOf([], { edition: '5.2.1' }), spellOf: shelf.spellOf });

  it('has one in another shape of its own be in that as it is read back', () => {
    const foe = piece('吸血鬼', 5, 'vampire', 195);
    const run = runOf([piece('戦士', 3, 'knight', 50)], [foe]);
    const [, { fighter }] = read(run);
    changeInto({ ...fightOf(), fighters: [fighter] }, fighter, 'bat');
    keepFighters(run, [fighter]);

    const back = readOne(run, foe);
    expect([back.shift, back.span, back.creature.speed.fly]).toEqual(['bat', 1, 30]);
    expect(back.unshifted?.speed).toEqual(shelf.monster('vampire').speed);
  });

  it('has one a spell turned be in the shape it chose, with what that brought and what of its own it kept', () => {
    const foe = piece('騎士', 5, 'knight', 52);
    const run = runOf([], [foe]);
    const [{ fighter }] = read(run);
    const asked = { again: true, quits: true, legendary: true } as const;
    const by: ShapedBy = { name: 'animal-shapes', by: 'x', turns: 90, mind: true, keeps: 'kind', hp: 'own', asked };
    shapeInto(fighter, shelf.monster('adult-black-dragon'), by, '5.2.1');
    fighter.tempHp = 12;
    keepFighters(run, [fighter]);

    const back = readOne(run, foe);
    expect(back).toMatchObject({ hp: 52, tempHp: 12, form: { id: 'adult-black-dragon', legendary: true } });
    expect(back.creature).toEqual(fighter.creature);
    expect(back.creature.legendary?.length).toBeGreaterThan(0);
    expect(back.creature.type).toBe('humanoid');
    expect(back.effects).toMatchObject([{ name: 'animal-shapes', turns: 90, reshapes: true, quits: true }]);
  });

  it('has one whose things fell off it as it took a shape be without them, in that and after', () => {
    const foe = piece('騎士', 5, 'knight', 52);
    const run = runOf([], [foe]);
    const [{ fighter }] = read(run);
    const battle = { ...fightOf(), fighters: [fighter] };
    expect(fighter.creature.ac).toBe(18);
    shapeInto(fighter, shelf.monster('mage'), { name: 'shapechange', by: 'x', gear: 'fallen' }, '5.2.1');
    shed(battle, fighter);
    keepFighters(run, [fighter]);

    const back = readOne(run, foe);
    expect([back.form?.gear, back.unclad, back.unshaped?.ac]).toEqual(['fallen', 600, 10]);
    dropEffects(back, () => true);
    keepFighters(run, [back]);
    const itself = readOne(run, foe);
    expect([itself.form, itself.unclad, itself.creature.ac]).toEqual([undefined, 600, 10]);
    expect(itself.creature.actions?.map(({ name }) => name)).toEqual(
      fighter.unshaped!.actions?.map(({ name }) => name)
    );
    dress(itself);
    keepFighters(run, [itself]);
    expect([readOne(run, foe).unclad, readOne(run, foe).creature.ac]).toEqual([undefined, 18]);
  });

  it('has one a spell turned into a thing be that, with what is left of it', () => {
    const foe = piece('騎士', 5, 'knight', 52);
    const run = runOf([], [foe]);
    const [{ fighter }] = read(run);
    shapeInto(
      fighter,
      turnedThingOf('thing-medium-iron')!,
      { name: 'true-polymorph', by: 'x', asked: { things: true } },
      '5.2.1'
    );
    hurt({ ...fightOf(), fighters: [fighter] }, fighter, [{ type: 'force', amount: 7 }], { name: 'x' }, rolls());
    keepFighters(run, [fighter]);

    const back = readOne(run, foe);
    expect(back).toMatchObject({ hp: 52, form: { id: 'thing-medium-iron', hp: 11, maxHp: 18, thing: true } });
    expect([back.creature.ac, back.creature.speed.walk, hasCondition(back, 'incapacitated')]).toEqual([19, 0, true]);
    expect(back.unshaped?.ac).toBe(shelf.monster('knight').ac);
  });

  it('has one of the two something has split into be as large as it is, and no larger', () => {
    const foe = piece('黒いプリン', 5, 'black-pudding', 34);
    const run = runOf([], [foe]);
    const [{ fighter }] = read(run);
    expect([fighter.creature.size, fighter.span]).toEqual(['large', 2]);
    fighter.lessened = 'medium';
    keepFighters(run, [fighter]);
    const back = readOne(run, foe);
    expect([back.creature.size, back.span, back.lessened]).toEqual(['medium', 1, 'medium']);
  });

  it('has a body another has the use of be on the side of that one, and be itself again once that is out', () => {
    const [hero, ghost] = [piece('戦士', 3, 'knight', 50), piece('幽霊', 5, 'ghost', 45)];
    const run = runOf([hero], [ghost]);
    const [body, rider] = read(run).map(({ fighter }) => fighter);
    body.effects.push({ name: 'Possession', from: rider.id, rides: true, sways: true });
    rider.effects.push({ name: 'gone', from: rider.id, riding: true });
    rider.gone = true;
    keepFighters(run, [body, rider]);

    const ridden = readOne(run, hero);
    expect([ridden.side, ridden.home, isPossessed(ridden)]).toEqual(['foes', 'party', true]);
    expect(ridden.creature.scores.slice(3)).toEqual(shelf.monster('ghost').scores.slice(3));
    expect(ridden.creature.scores.slice(0, 3)).toEqual(shelf.monster('knight').scores.slice(0, 3));
    expect(ridden.unridden?.scores).toEqual(shelf.monster('knight').scores);

    ridden.effects = [];
    keepFighters(run, [ridden]);
    const freed = readOne(run, hero);
    expect([freed.side, freed.home, freed.unridden]).toEqual(['party', undefined, undefined]);
  });

  it('has the resting place of a creature it matters to be where it was put down, wherever it goes', () => {
    const [vampire, knight] = [piece('吸血鬼', 5, 'vampire', 195), piece('騎士', 7, 'knight', 50)];
    const run = runOf([], [vampire, knight]);
    keepResting(
      run,
      read(run).map(({ mark, fighter: { creature, at } }) => ({ mark, creature, at }))
    );
    vampire.location = { name: 'table', x: 600, y: 200 };
    const fighter = readOne(run, vampire);
    keepFighters(run, [fighter]);
    expect([readOne(run, vampire).rests, readOne(run, knight).rests]).toEqual([4 * 20 + 5, undefined]);
  });

  it('has one that got away as mist be told from the dead, till a hand gives it hit points again', () => {
    const foe = piece('吸血鬼', 5, 'vampire', 195);
    const run = runOf([piece('戦士', 3, 'knight', 50)], [foe]);
    const [, { fighter }] = read(run);
    fighter.rests = 1;
    const force = { type: 'force' as const, amount: 500, thrown: { dice: '', faces: [], total: 500 } };
    hurt({ ...fightOf(), fighters: [fighter] }, fighter, [force] as never, { name: 'x' }, rolls());
    keepFighters(run, [fighter]);
    const hp = rulesFieldOf(foe, 'hp')!;
    hp.currentValue = '0';

    const away = readOne(run, foe);
    expect([away.dead, away.hp, away.shift, away.rests, away.escaped]).toEqual([
      undefined,
      0,
      'mist',
      1,
      { left: 1200 },
    ]);
    expect(escapedOf(run)).toEqual(new Set([fighter.id]));

    hp.currentValue = '30';
    const back = readOne(run, foe);
    expect([back.hp, back.dead, back.escaped]).toEqual([30, undefined, undefined]);
    expect(hasCondition(back, 'paralyzed')).toBe(false);
  });

  it('has a guardian hold the spell cast into it still', () => {
    const foe = piece('守護者', 5, 'shield-guardian', 142);
    const run = runOf([], [foe]);
    const [{ fighter }] = read(run);
    const stored = {
      known: { spell: 'fireball', level: 4 },
      by: 'm',
      dc: 14,
      bonus: 6,
      plus: 3,
      when: 'down' as const,
    };
    fighter.stored = stored;
    keepFighters(run, [fighter]);
    expect(readOne(run, foe).stored).toEqual(stored);
  });
});
