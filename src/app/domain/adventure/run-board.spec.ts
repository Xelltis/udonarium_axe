import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { markRulesField, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { battleOf, castOf, cellOf, keepBattle, keepFighters } from '@axe/domain/adventure/run-board';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunFight, type RunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { dummy, rulesShelf } from '@axe/testing/rules5e-fights';

describe('run-board', () => {
  const ground = openGround(20, 20);
  const store = ObjectStore.instance;
  const rules = {
    creatureOf: (key: object) => ('monster' in key && key.monster === 'unknown' ? undefined : dummy({ hp: 30 })),
    spellOf: rulesShelf('5.2.1').spellOf,
  };

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function piece(name: string, col: number, row: number, monster = 'dummy'): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.location = { name: 'table', x: col * 50, y: row * 50 };
    made.rulesKey = writeRulesKey({ edition: '5.2.1', monster });
    const hp = DataElement.create('HP', 22, { type: 'numberResource', currentValue: '9' });
    markRulesField(hp, 'hp');
    const order = DataElement.create('Order', '', {});
    markRulesField(order, 'order');
    made.detailDataElement!.appendChild(hp);
    made.detailDataElement!.appendChild(order);
    return made;
  }

  function runOf(heroes: GameCharacter[], foes: GameCharacter[]): DungeonRun {
    const everybody = store.getObjects<GameCharacter>(GameCharacter);
    const run = new DungeonRun('run');
    run.edition = '5.1';
    run.heroes = JSON.stringify(markForScenes(heroes, everybody));
    run.bands = JSON.stringify([{ id: '0', room: 1, mood: 'guard', pieces: markForScenes(foes, everybody) }]);
    run.initialize();
    return run;
  }

  const everybody = () => store.getObjects<GameCharacter>(GameCharacter);

  it('reads where everybody stands and their hit points off the pieces, the rest from what was kept', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([hero], [foe]);
    run.fighters = JSON.stringify({ [foe.sceneKey]: { tempHp: 4, reacted: true, hp: 99 } });

    const [one, other] = castOf(run, everybody(), ground.grid, rules);

    expect(one).toMatchObject({ mark: hero.sceneKey, piece: hero, band: null });
    expect(one.fighter).toMatchObject({ side: 'party', at: 83, hp: 9, maxHp: 22, tempHp: 0, initiative: 10 });
    expect(other.band?.id).toBe('0');
    expect(other.fighter).toMatchObject({ side: 'foes', at: 87, hp: 9, tempHp: 4, reacted: true });
  });

  it('leaves out one who is gone, one off the board, and one the rules know nothing of', () => {
    const kept = piece('戦士', 3, 4);
    const left = piece('僧侶', 4, 4);
    const away = piece('盗賊', 5, 4);
    const off = piece('魔術師', 40, 4);
    const run = runOf([left, away, off, kept], [piece('謎', 9, 9, 'unknown')]);
    left.destroy();
    away.setLocation('graveyard');
    expect(castOf(run, everybody(), ground.grid, rules).map(({ piece }) => piece.name)).toEqual(['戦士']);
  });

  it('takes an item of the sheet with nothing in it for what the rules say, and nought for nought', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    const hp = rulesFieldOf(hero, 'hp')!;
    hp.value = '';
    hp.currentValue = '';
    expect(castOf(run, everybody(), ground.grid, rules)[0].fighter).toMatchObject({ hp: 30, maxHp: 30 });
    hp.currentValue = '0';
    expect(castOf(run, everybody(), ground.grid, rules)[0].fighter.hp).toBe(0);
  });

  it('goes by the armour class, the initiative and the speed of the sheet, where somebody has changed them by hand', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    const creature = () => castOf(run, everybody(), ground.grid, rules)[0].fighter.creature;
    const written = creature();
    const ac = DataElement.create('AC', `${written.ac}`, {});
    const speed = DataElement.create('Speed', `${written.speed.walk / 5}`, {});
    markRulesField(ac, 'ac');
    const initiative = DataElement.create('Initiative', `${written.initiative}`, {});
    markRulesField(speed, 'speed');
    markRulesField(initiative, 'initiative');
    hero.detailDataElement!.appendChild(ac);
    hero.detailDataElement!.appendChild(initiative);
    hero.detailDataElement!.appendChild(speed);
    expect(creature()).toEqual(written);

    ac.value = '19';
    speed.value = '4';
    expect(creature()).toEqual({ ...written, ac: 19, speed: { ...written.speed, walk: 20 } });
    initiative.value = '+7';
    expect(creature().initiative).toBe(7);
    ac.value = '';
    initiative.value = '';
    speed.value = 'ゆっくり';
    expect(creature()).toEqual(written);
  });

  it('keeps a fight so that it is read back as it stood, and nothing of what is as it began', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([hero], [foe]);
    const order = [foe.sceneKey, hero.sceneKey];
    const fight: RunFight = {
      bands: ['0'],
      order,
      standing: [],
      who: foe.sceneKey,
      round: 3,
      nth: 7,
      busy: false,
      ambush: true,
      sprung: false,
    };
    run.fight = JSON.stringify(fight);

    const read = () => battleOf(run, castOf(run, everybody(), ground.grid, rules), ground, rules, 2);
    const battle = read();
    expect(battle).toMatchObject({ edition: '5.1', round: 2, turn: foe.sceneKey });
    expect(battle.fighters.map(({ id }) => id)).toEqual(order);

    const [biter, bitten] = battle.fighters;
    biter.spent = { feet: 15, dashed: 0, walks: 1, action: true };
    biter.used = { Claws: 1 };
    bitten.effects.push({ name: 'Claws', from: biter.id, condition: 'paralyzed', turns: 2 });
    battle.standing.push({ spell: 'web', from: biter.id, cells: [4], level: 2, dc: 13, bonus: 0, plus: 0, turns: 9 });
    keepBattle(run, battle, fight);

    expect(readFightersKept(run.fighters)).toEqual({
      [biter.id]: { spent: biter.spent, used: { Claws: 1 } },
      [bitten.id]: { effects: bitten.effects },
    });
    expect(readRunFight(run.fight)).toMatchObject({ round: 3, standing: [{ spell: 'web', turns: 9 }] });
    expect({ ...read(), bestiary: null }).toEqual({ ...battle, bestiary: null });
  });

  it('fills again the spaces the spells left fill as the fight is read, and no others', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([hero], [foe]);
    const guardian = { spell: 'guardian-of-faith', from: hero.sceneKey, level: 4, dc: 13, bonus: 0, plus: 0, turns: 9 };
    const fight = { bands: ['0'], order: [hero.sceneKey, foe.sceneKey], who: hero.sceneKey, round: 1, nth: 0 };
    run.fight = JSON.stringify({ ...fight, standing: [{ ...guardian, fills: { at: 45, span: 2 } }, guardian] });

    const { ground: read } = battleOf(run, castOf(run, everybody(), ground.grid, rules), ground, rules, 1);

    expect([45, 46, 65, 66].map((cell) => read.cells[cell] & GROUND.solid)).toEqual([1, 1, 1, 1]);
    expect([...read.cells].filter((one) => one !== 0)).toHaveLength(4);
    expect(ground.cells.every((one) => one === 0)).toBe(true);
  });

  it('has those who are no part of the fight stand about, and nobody where none is going on', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const other = piece('骸骨', 9, 4);
    const run = runOf([hero], [foe, other]);
    const about = () =>
      battleOf(run, castOf(run, everybody(), ground.grid, rules), ground, rules, 1).about!.map(({ id }) => id);
    expect(about()).toEqual([]);
    run.fight = JSON.stringify({ bands: ['0'], order: [hero.sceneKey, foe.sceneKey], standing: [], who: '' });
    expect(about()).toEqual([other.sceneKey]);
  });

  it('does not let what a fight does reach what was kept before it is written down', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    run.fighters = JSON.stringify({ [hero.sceneKey]: { used: { Wind: 1 }, effects: [{ name: 'Bless', from: 'x' }] } });
    const before = run.fighters;
    const [{ fighter }] = castOf(run, everybody(), ground.grid, rules);
    fighter.used['Wind'] = 2;
    fighter.effects.length = 0;
    expect(run.fighters).toBe(before);
  });

  it('takes the hand’s word for who is up, who has fallen and who lies on the ground', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([hero], [foe]);
    const read = () => castOf(run, everybody(), ground.grid, rules).map(({ fighter }) => fighter);
    const fallen = { name: 'fallen', from: hero.sceneKey, condition: 'unconscious' };
    run.fighters = JSON.stringify({ [hero.sceneKey]: { effects: [fallen], saved: 1, failed: 2, steady: true } });
    expect(read()[0].effects).toEqual([]);
    expect(read()[0]).not.toMatchObject({ saved: 1 });
    expect(Object.keys(read()[0])).not.toEqual(expect.arrayContaining(['failed']));

    for (const one of [hero, foe]) rulesFieldOf(one, 'hp')!.currentValue = '0';
    expect(read().map(({ dead }) => dead)).toEqual([undefined, true]);
    expect(read()[0]).toMatchObject({ effects: [fallen], saved: 1, failed: 2, steady: true });
    run.fighters = '';
    expect(read()[0].effects).toEqual([fallen]);

    foe.prone = '1';
    expect(read()[1].effects).toEqual([{ name: 'prone', from: foe.sceneKey, condition: 'prone' }]);
    foe.prone = '';
    run.fighters = JSON.stringify({ [foe.sceneKey]: { effects: [{ name: 'trip', from: 'x', condition: 'prone' }] } });
    expect(read()[1].effects).toEqual([]);
  });

  it('has one whose will is taken fight for the other side while that lasts, a hero still a hero', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([hero], [foe]);
    const taken = { name: 'dominate-monster', from: 'x', condition: 'charmed', sways: true };
    run.fighters = JSON.stringify({ [hero.sceneKey]: { effects: [taken] }, [foe.sceneKey]: { effects: [taken] } });
    const read = () => castOf(run, everybody(), ground.grid, rules).map(({ fighter }) => fighter);
    expect(read().map(({ side, home }) => [side, home])).toEqual([
      ['foes', 'party'],
      ['party', 'foes'],
    ]);
    rulesFieldOf(hero, 'hp')!.currentValue = '0';
    expect(read()[0]).toMatchObject({ side: 'foes', home: 'party' });
    expect(read()[0].dead).toBeUndefined();
    keepFighters(run, read());
    expect(read().map(({ side, home }) => [side, home])).toEqual([
      ['foes', 'party'],
      ['party', 'foes'],
    ]);
    run.fighters = '';
    expect(read().map(({ side, home }) => [side, home])).toEqual([
      ['party', undefined],
      ['foes', undefined],
    ]);
  });

  it('leaves one who died dead while it has no hit points, and has it back once given some', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    run.fighters = JSON.stringify({ [hero.sceneKey]: { dead: true } });
    const hp = rulesFieldOf(hero, 'hp')!;
    hp.currentValue = '0';
    const read = () => castOf(run, everybody(), ground.grid, rules)[0].fighter;
    expect(read()).toMatchObject({ dead: true, effects: [] });
    hp.currentValue = '5';
    expect(read().dead).toBeUndefined();
  });

  it('has them wear what they put on, and the fight take what it uses out of the pouch and leave the rest', () => {
    const [hero, other] = [piece('戦士', 3, 4), piece('盗賊', 4, 4)];
    const run = runOf([hero, other], [piece('屍鬼', 7, 4)]);
    const worn = { [hero.sceneKey]: ['ring-of-protection'] };
    run.pouch = JSON.stringify({ gold: 12, items: { 'potion-of-healing': 2 }, worn });
    const fight = { bands: ['0'], order: [hero.sceneKey], standing: [], who: hero.sceneKey, round: 1, nth: 0 };
    run.fight = JSON.stringify(fight);
    const cast = castOf(run, everybody(), ground.grid, rules);
    const bare = dummy({}).ac;
    expect(cast.map(({ fighter }) => fighter.creature.ac)).toEqual([bare + 1, bare, bare]);

    const battle = battleOf(run, cast, ground, rules, 1);
    expect(battle.pouch).toEqual({ 'potion-of-healing': 2 });
    battle.pouch!['potion-of-healing'] = 1;
    expect(readRunPouch(run.pouch).items).toEqual({ 'potion-of-healing': 2 });
    keepBattle(run, battle, readRunFight(run.fight)!);
    expect(readRunPouch(run.pouch)).toEqual({ gold: 12, items: { 'potion-of-healing': 1 }, worn });
  });

  it('finds the cell a piece is nearest to', () => {
    expect(cellOf({ location: { name: 'table', x: 148, y: 52 } }, ground.grid)).toBe(23);
    expect(cellOf({ location: { name: 'table', x: -60, y: 0 } }, ground.grid)).toBe(-1);
  });
});
