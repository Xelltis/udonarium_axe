import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { markRulesField, type RulesField, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import {
  battleOf,
  type BoardRules,
  castOf,
  cellOf,
  keepAiling,
  keepBattle,
  keepCarried,
  keepFighters,
  keepStands,
} from '@axe/domain/adventure/run-board';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunFight, type RunFight } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Creature, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';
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

  it('writes down how what somebody comes by stands, over nothing else that is kept of them', () => {
    const run = runOf([], []);
    const blade = 'nine-lives-stealer/Longsword';
    const kit = { worn: [blade], bag: [], gold: 0 };
    keepStands(run, 'a', kit, '5.2.1');
    expect(run.fighters).toBe('');
    run.fighters = JSON.stringify({ a: { tempHp: 4, used: { rage: 1 } }, b: { tempHp: 2 } });
    keepStands(run, 'a', { ...kit, stands: { [blade]: { [blade]: { used: 6 } } } }, '5.2.1');
    expect(readFightersKept(run.fighters)).toEqual({
      a: { tempHp: 4, used: { rage: 1, [blade]: 6 } },
      b: { tempHp: 2 },
    });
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

  it('has one as it is without what it wears by the sheet too, each less what comes of wearing it', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    const worn = ['ring-of-protection', 'stone-of-good-luck', 'boots-of-striding-and-springing'];
    run.pouch = JSON.stringify({ gold: 0, items: {}, worn: { [hero.sceneKey]: worn } });
    const plain = dummy({ hp: 30, speed: { walk: 20 } });
    const creature = () =>
      castOf(run, everybody(), ground.grid, { ...rules, creatureOf: () => plain })[0].fighter.creature;
    const of = ({ ac, initiative, speed: { walk } }: Creature): number[] => [ac, initiative, walk];
    const [ac, initiative] = of(plain);
    const write = (field: RulesField, value: number): void => {
      const written = DataElement.create(field, `${value}`, {});
      markRulesField(written, field);
      hero.detailDataElement!.appendChild(written);
    };
    write('ac', ac + 1);
    write('initiative', initiative + 1);
    expect([of(creature()), of(creature().bare!)]).toEqual([
      [ac + 1, initiative + 1, 30],
      [ac, initiative, 20],
    ]);
    write('speed', 8);
    expect([of(creature()), of(creature().bare!)]).toEqual([
      [ac + 1, initiative + 1, 40],
      [ac, initiative, 30],
    ]);
  });

  it('tells what an adventurer is in other clothes, with its magic on and what its sheet was changed to by hand', () => {
    const { spells } = rulesShelf('5.1');
    const books: BoardRules = {
      spellOf: rulesShelf('5.1').spellOf,
      creatureOf: (key, clothes) =>
        'role' in key ? adventurerOf(key.role, key.level, key.edition, { spells, pack: key.pack, clothes }) : dummy(),
    };
    const [hero, foe] = [piece('戦士', 3, 4), piece('屍鬼', 7, 4)];
    hero.rulesKey = writeRulesKey({ edition: '5.1', role: 'fighter', level: 1 });
    const run = runOf([hero], [foe]);
    run.pouch = writeRunPouch({ gold: 0, items: {}, worn: { [hero.sceneKey]: ['cloak-of-protection'] } });
    const cast = castOf(run, everybody(), ground.grid, books);
    const battle = battleOf(run, cast, ground, books, 1);
    const [me, other] = battle.fighters;
    const { ac } = me.creature;
    const shielded = me.creature.tags?.includes('shield') === true;
    const now = battle.redress!(me, { shield: !shielded });
    expect([now!.ac - ac, now!.gear]).toEqual([shielded ? -2 : 2, ['cloak-of-protection']]);
    expect(now!.bare!.ac - me.creature.bare!.ac).toBe(shielded ? -2 : 2);
    expect(battle.redress!(other, {})).toBeUndefined();
  });

  it('tells what an adventurer is with a magic shield they take up, or a plain one in place of that', () => {
    const { spells, spellOf } = rulesShelf('5.1');
    const books: BoardRules = {
      spellOf,
      creatureOf: (key, clothes) =>
        'role' in key ? adventurerOf(key.role, key.level, key.edition, { spells, pack: key.pack, clothes }) : dummy(),
    };
    const hero = piece('戦士', 3, 4);
    const pack = { weapons: [{ of: 'longsword' as const, count: 1 }], armour: 'chain-mail' as const };
    hero.rulesKey = writeRulesKey({ edition: '5.1', role: 'fighter', level: 1, pack });
    const run = runOf([hero], [piece('屍鬼', 7, 4)]);
    run.pouch = writeRunPouch({ gold: 0, items: { 'shield-2': 1 }, worn: { [hero.sceneKey]: ['shield-1'] } });
    const battle = battleOf(run, castOf(run, everybody(), ground.grid, books), ground, books, 1);
    const [me] = battle.fighters;
    const dressed = (taken?: string) => battle.redress!(me, { shield: true }, taken)!;
    const bare = battle.redress!(me, { shield: false })!;
    expect(bare.gear ?? []).toEqual([]);
    expect([dressed('shield-2'), dressed()].map(({ ac, gear = [] }) => [ac - bare.ac, gear])).toEqual([
      [4, ['shield-2']],
      [2, []],
    ]);
    expect(battle.redress!(me, {})?.gear).toEqual(['shield-1']);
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
    expect(readRunFight(run.fight)).not.toHaveProperty('dropped');
    const told = (one: Battle) => ({ ...one, bestiary: null, redress: null });
    expect(told(read())).toEqual(told(battle));

    battle.dropped = [
      { who: biter.id, name: 'Greatsword', at: 4 },
      { who: biter.id, name: 'Dagger', at: 4, own: true },
    ];
    keepBattle(run, battle, fight);
    expect(readRunFight(run.fight)?.dropped).toEqual(battle.dropped);
    expect(read().dropped).toEqual(battle.dropped);
  });

  it('has one who readied a spell in place of another have it still as it is read back', () => {
    const hero = piece('僧侶', 3, 4);
    const run = runOf([hero], []);
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 13,
      bonus: 5,
      slots: { 3: 1 },
      spells: [{ spell: 'bless', slot: 1 }],
      readies: { cures: ['remove-curse'], spares: ['bless'] },
    };
    const read = () => castOf(run, everybody(), ground.grid, { ...rules, creatureOf })[0].fighter;
    const creatureOf = () => dummy({ actions: [casting] });
    const readied = [{ spell: { spell: 'remove-curse', slot: 3 }, instead: { spell: 'bless', slot: 1 } }];
    const spells = () => read().creature.actions?.map((one) => (one.kind === 'spells' ? one.spells : []));
    expect(spells()).toEqual([[{ spell: 'bless', slot: 1 }]]);

    const fighter = { ...read(), readied };
    keepFighters(run, [fighter]);

    expect(read().readied).toEqual(readied);
    expect(spells()).toEqual([[{ spell: 'remove-curse', slot: 3 }]]);
  });

  it('has what one wrote into its book, whose names it holds and what it may choose anew still be so as it is read back', () => {
    const hero = piece('魔術師', 3, 4);
    const run = runOf([hero], []);
    const casting: SpellsAction = {
      kind: 'spells',
      name: 'Spellcasting',
      text: '',
      dc: 13,
      bonus: 5,
      slots: { 1: 2 },
      spells: [{ spell: 'sleep', slot: 1 }],
      inscribes: { of: 'wizard', top: 1, holds: ['sleep'] },
    };
    const alarm = { id: 'alarm', name: 'Alarm', level: 1, ritual: true } as Spell;
    const shelf = { ...rules, creatureOf: () => dummy({ actions: [casting] }), spellOf: () => alarm };
    const read = () => castOf(run, everybody(), ground.grid, shelf)[0].fighter;
    const kept = { scribed: ['alarm'], named: ['a', 'b'], afresh: { after: 'longRest' as const, picks: { one: 'x' } } };
    keepFighters(run, [{ ...read(), ...kept }]);
    expect(read()).toMatchObject(kept);
    expect(read().creature.actions).toMatchObject([
      { inscribes: { holds: ['sleep', 'alarm'] }, rituals: { book: ['alarm'] } },
    ]);
  });

  it('has what has corroded of what one has still be so as it is read back', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    const read = () => castOf(run, everybody(), ground.grid, rules)[0].fighter;
    const corroded = { armour: { of: 'plate', less: 2 }, shield: 1, weapons: { Longsword: 5 } } as const;
    keepFighters(run, [{ ...read(), corroded }]);
    expect(read().corroded).toEqual(corroded);
    keepFighters(run, [{ ...read(), corroded: undefined }]);
    expect(read().corroded).toBeUndefined();
  });

  it('has what one holds, has left to shoot and may find again still be so as it is read back', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    const read = () => castOf(run, everybody(), ground.grid, rules)[0].fighter;
    const arms = { grip: ['Dagger'], ready: ['Longbow'], quiver: { arrow: 7 }, strewn: { arrow: 3 } };
    keepFighters(run, [{ ...read(), ...arms }]);
    expect(read()).toMatchObject(arms);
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

  it('has all the spells of the books at hand, for what casts any there is, and none without books', () => {
    const run = runOf([piece('戦士', 3, 4)], []);
    const cast = castOf(run, everybody(), ground.grid, rules);
    const { spells } = rulesShelf('5.2.1');
    expect(battleOf(run, cast, ground, { ...rules, spells }, 1).book).toBe(spells);
    expect(battleOf(run, cast, ground, rules, 1)).not.toHaveProperty('book');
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

  it('keeps who is up against the ceiling, and how high that is', () => {
    const one = piece('戦士', 3, 4);
    const run = runOf([one], []);
    const read = () => castOf(run, everybody(), ground.grid, rules)[0].fighter;
    keepFighters(run, [{ ...read(), up: 15, overhead: true }]);
    expect(read()).toMatchObject({ up: 15, overhead: true });
    keepFighters(run, [{ ...read(), up: undefined, overhead: undefined }]);
    expect([read().up, read().overhead]).toEqual([undefined, undefined]);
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

  it('reads the uses of Lay on Hands kept before its store was counted in points as five points each', () => {
    const hero = piece('戦士', 3, 4);
    const run = runOf([hero], []);
    const read = () => castOf(run, everybody(), ground.grid, rules)[0].fighter.used;
    run.fighters = JSON.stringify({ [hero.sceneKey]: { used: { 'Lay on Hands': 2, Wind: 1 } } });
    expect(read()).toEqual({ 'Lay on Hands pool': 10, Wind: 1 });
    run.fighters = JSON.stringify({ [hero.sceneKey]: { used: { 'Lay on Hands': 1, 'Lay on Hands pool': 3 } } });
    expect(read()).toEqual({ 'Lay on Hands pool': 8 });
    run.fighters = JSON.stringify({ [hero.sceneKey]: { used: { 'Lay on Hands pool': 3 } } });
    expect(read()).toEqual({ 'Lay on Hands pool': 3 });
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

  it('has a foe the damage left lying lie there, and one a hand brought to no hit points dead', () => {
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([], [foe]);
    const read = () => castOf(run, everybody(), ground.grid, rules)[0].fighter;
    const fallen = { name: 'fallen', from: foe.sceneKey, condition: 'unconscious' };
    rulesFieldOf(foe, 'hp')!.currentValue = '0';
    run.fighters = JSON.stringify({ [foe.sceneKey]: { effects: [fallen] } });
    expect(read()).toMatchObject({ hp: 0, effects: [fallen] });
    expect(read().dead).toBeUndefined();
    run.fighters = '';
    expect(read()).toMatchObject({ hp: 0, dead: true, effects: [] });
  });

  it('has the foes who carry the plague or have the fever still do so as the fight is read', () => {
    const [hero, rat, spy] = [piece('戦士', 3, 4), piece('鼠', 7, 4), piece('密偵', 9, 4)];
    const run = runOf([hero], [rat, spy]);
    keepAiling(run, { carriers: [rat.sceneKey], feverish: spy.sceneKey });
    const [me, one, other] = castOf(run, everybody(), ground.grid, rules).map(({ fighter }) => fighter);

    expect([me.carries, one.carries, other.carries]).toEqual([undefined, 'sewer-plague', undefined]);
    expect(other.effects.map(({ name, sick, condition }) => [name, sick?.id, condition])).toEqual([
      ['Cackle Fever', 'cackle-fever', undefined],
      ['Cackle Fever', undefined, 'exhaustion'],
    ]);
    const before = run.fighters;
    keepAiling(run, { carriers: [] });
    expect(run.fighters).toBe(before);
  });

  it('goes by whether sicknesses are caught there and minds break by the tables, as the room is set', () => {
    const run = runOf([piece('戦士', 3, 4)], [piece('鼠', 7, 4)]);
    const goesBy = (options: string): unknown[] => {
      run.options = options;
      const { taints, maddens } = battleOf(run, castOf(run, everybody(), ground.grid, rules), ground, rules, 1);
      return [taints, maddens];
    };

    expect(goesBy('')).toEqual([true, undefined]);
    expect(goesBy('{"ailments":false,"madness":true}')).toEqual([undefined, true]);
  });

  it('counts the beasts a druid meets unless the room is set otherwise, and keeps those it has met', () => {
    const run = runOf([piece('森の人', 3, 4)], []);
    const read = () => castOf(run, everybody(), ground.grid, rules);
    const counts = (options: string): unknown => {
      run.options = options;
      return battleOf(run, read(), ground, rules, 1).meets;
    };
    expect([counts(''), counts('{"beastsMet":false}')]).toEqual([true, undefined]);

    const [{ fighter }] = read();
    keepFighters(run, [{ ...fighter, beastsMet: ['stirge'] }]);
    expect(read()[0].fighter.beastsMet).toEqual(['stirge']);
  });

  it('keeps how many heads one has left, and what it was dealt in the turn going on', () => {
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([], [foe]);
    const read = () => castOf(run, everybody(), ground.grid, rules).map(({ fighter }) => fighter);
    const [fighter] = read();
    fighter.heads = { of: 'hydra', left: 3, lost: 2, stopped: true };
    fighter.harmed = { slashing: 12 };
    keepFighters(run, [fighter]);
    expect(read()[0]).toMatchObject({
      heads: { of: 'hydra', left: 3, lost: 2, stopped: true },
      harmed: { slashing: 12 },
    });
  });

  it('has a golem gone berserk still be on nobody’s side when it is read back', () => {
    const hero = piece('戦士', 3, 4);
    const foe = piece('屍鬼', 7, 4);
    const run = runOf([hero], [foe]);
    const wild = { name: 'Berserk', from: foe.sceneKey, wild: true };
    run.fighters = JSON.stringify({ [foe.sceneKey]: { effects: [wild] } });
    const read = () => castOf(run, everybody(), ground.grid, rules).map(({ fighter }) => fighter);
    expect(read()[1]).toMatchObject({ side: 'wild', home: 'foes' });
    keepFighters(run, read());
    expect(read()[1]).toMatchObject({ side: 'wild', home: 'foes' });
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
    const goods = { rope: 1, torch: 3 };
    run.pouch = JSON.stringify({ gold: 12, change: 40, items: { 'potion-of-healing': 2 }, worn, goods });
    const fight = { bands: ['0'], order: [hero.sceneKey], standing: [], who: hero.sceneKey, round: 1, nth: 0 };
    run.fight = JSON.stringify(fight);
    const cast = castOf(run, everybody(), ground.grid, rules);
    const bare = dummy({}).ac;
    expect(cast.map(({ fighter }) => fighter.creature.ac)).toEqual([bare + 1, bare, bare]);

    const battle = battleOf(run, cast, ground, rules, 1);
    expect(battle.pouch).toEqual({ 'potion-of-healing': 2 });
    battle.pouch!['potion-of-healing'] = 1;
    expect([battle.purse, battle.goods]).toEqual([12.4, goods]);
    battle.purse = 7.38;
    battle.goods = { rope: 1, torch: 2 };
    expect(readRunPouch(run.pouch).items).toEqual({ 'potion-of-healing': 2 });
    keepBattle(run, battle, readRunFight(run.fight)!);
    expect(readRunPouch(run.pouch)).toEqual({
      gold: 7,
      change: 38,
      items: { 'potion-of-healing': 1 },
      worn,
      goods: { rope: 1, torch: 2 },
    });
  });

  it('takes the party of a run nobody wrote the goods of down for to have what they set out with, till that is written', () => {
    const [hero, foe] = [piece('戦士', 3, 4), piece('屍鬼', 7, 4)];
    const run = runOf([hero], [foe]);
    run.pouch = JSON.stringify({ gold: 12, items: {}, worn: {} });
    const read = () => battleOf(run, castOf(run, everybody(), ground.grid, rules), ground, rules, 1);
    const battle = read();
    expect(battle.goods).toMatchObject({ rope: 1, backpack: 1 });
    expect(readRunPouch(run.pouch).goods).toBeUndefined();
    keepCarried(run, { goods: { sack: 1 } });
    expect(read().goods).toEqual({ sack: 1 });
  });

  it('has one whose magic is stilled wear nothing but plain things as it is read back', () => {
    const [hero, other] = [piece('戦士', 3, 4), piece('盗賊', 4, 4)];
    const run = runOf([hero, other], [piece('屍鬼', 7, 4)]);
    run.pouch = JSON.stringify({
      gold: 0,
      items: {},
      worn: { [hero.sceneKey]: ['ring-of-protection'], [other.sceneKey]: ['ring-of-protection'] },
    });
    run.fighters = JSON.stringify({ [hero.sceneKey]: { stilled: true } });
    const [first, second] = castOf(run, everybody(), ground.grid, rules).map(({ fighter }) => fighter);
    const bare = dummy({}).ac;
    expect([first.stilled, first.creature.ac, second.creature.ac]).toEqual([true, bare, bare + 1]);
    expect(first.creature.enchanted?.ac).toBe(bare + 1);
  });

  it('finds the cell a piece is nearest to', () => {
    expect(cellOf({ location: { name: 'table', x: 148, y: 52 } }, ground.grid)).toBe(23);
    expect(cellOf({ location: { name: 'table', x: -60, y: 0 } }, ground.grid)).toBe(-1);
  });
});
