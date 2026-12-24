import { TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepBattle, keepFighters } from '@axe/domain/adventure/run-board';
import {
  changeRunOptions,
  readFightersKept,
  readMarks,
  readRunBands,
  readRunFight,
  readShaped,
  type RunFight,
} from '@axe/domain/adventure/run-records';
import { foesOf, heroesOf } from '@axe/domain/adventure/run-sides';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { dropEffects, stopHolding, unshape } from '@axe/domain/rules5e/conditions';
import { grant } from '@axe/domain/rules5e/harm';
import { severLimbs } from '@axe/domain/rules5e/lost-parts';
import { bidFamiliar, familiarDeeds } from '@axe/domain/rules5e/pocketing';
import { shapeInto } from '@axe/domain/rules5e/shapes';
import { callUp } from '@axe/domain/rules5e/summons';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { mapModelOf } from '@axe/testing/map-models';
import { rulesShelf } from '@axe/testing/rules5e-fights';

describe('AdventureCalledService', () => {
  let boards: AdventureBoardService;
  let stage: AdventureStageService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    boards = TestBed.inject(AdventureBoardService);
    stage = TestBed.inject(AdventureStageService);
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    GameObject.watcher = null;
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<{ floor: LittleFloor; board: AdventureBoard }> {
    const floor = littleFloor(rows);
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    await boards.prepare(floor.run);
    return { floor, board: boards.read(floor.run)! };
  }

  const cast = (id: string): SpellCast => {
    const spell = rulesShelf('5.2.1').spellOf(id)!;
    return { spell, known: { spell: id }, level: spell.level, dc: 15, bonus: 7, plus: 4 };
  };
  const fighterOf = (board: AdventureBoard, piece: GameCharacter): Fighter =>
    board.cast.find(({ mark }) => mark === piece.sceneKey)!.fighter;
  const pictureOf = (piece: GameCharacter): string =>
    `${piece.imageDataElement!.getFirstElementByName('imageIdentifier')!.value}`;
  const pieceMarked = (mark: string): GameCharacter | undefined =>
    store.getObjects<GameCharacter>(GameCharacter).find(({ sceneKey }) => sceneKey === mark);

  /** Has somebody of a board call up what a spell calls, written down and shown as a thing done is. */
  function calls(board: AdventureBoard, by: GameCharacter, spell: string, fight?: RunFight): Beat[] {
    const caster = fighterOf(board, by);
    const beats = callUp(board.battle, caster, cast(spell), caster.at + 1, () => 0.4);
    if (fight) keepBattle(board.run, board.battle, fight);
    else keepFighters(board.run, board.battle.fighters);
    stage.showAtOnce(board, beats);
    return beats;
  }

  it('has one a spell calls up stand as a piece of the party, played as its caster is, and read as what it is', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    hero.owner = 'somebody';
    hero.autoPlay = '1';

    const [beat] = calls(board, hero, 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];

    const piece = pieceMarked(beat.as)!;
    expect(readMarks(floor.run.allies)).toEqual([beat.as]);
    expect(floor.standing(piece)).toEqual([1, 0]);
    expect(piece).toMatchObject({ partyIdentifier: heroesOf(floor.run), owner: 'somebody', autoPlay: '1' });
    expect(piece.isNpc).toBeFalsy();
    expect(said.join('\n')).toContain(piece.name);

    const now = boards.read(floor.run)!;
    const called = now.cast.find(({ mark }) => mark === beat.as)!;
    expect(called).toMatchObject({ ally: true, band: null });
    expect(called.fighter).toMatchObject({ side: 'party', calledBy: hero.sceneKey, called: beat.called });
    expect(called.fighter.creature).toMatchObject({ id: 'draconic-spirit', hp: called.fighter.hp });
    expect(called.fighter.effects).toEqual([
      { name: 'summon-dragon', from: hero.sceneKey, binds: true, held: true, turns: 600 },
    ]);
    expect(now.cast.filter(({ ally }) => !ally).map(({ mark }) => mark)).toEqual(board.cast.map(({ mark }) => mark));
    expect(TestBed.inject(AdventureRunService).goesByItself(piece)).toBe(true);
  });

  it('numbers those of a kind that come after the first, so that each has a name of its own', async () => {
    const { floor } = await laid('a....G', '......', '......');
    const [first, second] = ['one', 'other'].map((id) => {
      const board = boards.read(floor.run)!;
      board.battle.remains = [{ id, at: 1, span: 1, of: 'corpse' }];
      return calls(board, floor.piece('a'), 'animate-dead') as Extract<Beat, { is: 'summon' }>[];
    });
    const names = [...first, ...second].map(({ as }) => pieceMarked(as)!.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names[1]).toBe(`${names[0]} 2`);
  });

  it('has a heap of bones gone from the table once a skeleton has risen out of it, and no other', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const heaps = [1, 4].map((col) => {
      const heap = Terrain.create('bones', 1, 1, 1, '', '');
      heap.location = { name: 'table', x: col * 50, y: 50 };
      heap.modelIdentifier = mapModelOf('prop_boneHeap');
      board.table.appendChild(heap);
      return heap;
    });
    const now = boards.read(floor.run)!;
    expect(now.battle.remains?.map(({ id }) => id)).toEqual(heaps.map(({ identifier }) => identifier));
    const [beat] = calls(now, floor.piece('a'), 'animate-dead') as Extract<Beat, { is: 'summon' }>[];
    expect([beat.called.id, beat.rises]).toEqual(['skeleton', { from: heaps[0].identifier, as: 'body' }]);
    expect(board.table.terrains.filter((one) => heaps.includes(one))).toEqual([heaps[1]]);
  });

  it('has a copy of somebody go by the name of that one and look like it, as strong as it was copied', async () => {
    const { floor, board } = await laid('ab...G', '......', '......');
    const [hero, friend] = ['a', 'b'].map(floor.piece);
    friend.imageDataElement!.getFirstElementByName('imageIdentifier')!.value = 'its-own-picture';
    const caster = fighterOf(board, hero);
    const copied = fighterOf(board, friend);
    copied.used = { 'Second Wind': 1 };
    const beats = callUp(board.battle, caster, cast('simulacrum'), caster.at, () => 0.4, copied);
    keepFighters(board.run, board.battle.fighters);
    stage.showAtOnce(board, beats);

    const [beat] = beats as Extract<Beat, { is: 'summon' }>[];
    const piece = pieceMarked(beat.as)!;
    expect(piece.name).toBe('bの写し身');
    expect(pictureOf(piece)).toBe('its-own-picture');
    const { ally, fighter } = boards.read(floor.run)!.cast.find(({ mark }) => mark === beat.as)!;
    const half = Math.floor(copied.maxHp / 2);
    expect(ally).toBe(true);
    expect(fighter).toMatchObject({ hp: half, maxHp: half, calledBy: hero.sceneKey, used: { 'Second Wind': 1 } });
    expect(fighter.creature).toEqual(beat.called.copy);
  });

  it('keeps a familiar sent off as it was with its caster, off the table', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const [beat] = calls(board, hero, 'find-familiar') as Extract<Beat, { is: 'summon' }>[];
    const now = boards.read(floor.run)!;
    fighterOf(now, pieceMarked(beat.as)!).used = { spare: 1 };
    const sendsOff = familiarDeeds(now.battle, fighterOf(now, hero), 'action').find(({ bids }) => bids === 'off')!;
    const beats = bidFamiliar(now.battle, fighterOf(now, hero), sendsOff, undefined, () => 0.4);
    keepFighters(floor.run, now.battle.fighters);
    stage.showAtOnce(now, beats);

    expect(pieceMarked(beat.as)).toBeUndefined();
    expect(readMarks(floor.run.allies)).toEqual([]);
    const { pocketed } = fighterOf(boards.read(floor.run)!, hero);
    expect(pocketed).toMatchObject({ spell: 'find-familiar', used: { spare: 1 } });
  });

  it('has the adventure lost with all of the party dead, whatever they have called up still standing', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    calls(board, hero, 'find-familiar');
    const now = boards.read(floor.run)!;
    const clock = TestBed.inject(AdventureClockService);
    clock.pass(now, 6);
    expect(floor.run.isLost).toBe(false);
    fighterOf(now, hero).dead = true;
    clock.pass(now, 6);
    expect(floor.run.isLost).toBe(true);
  });

  it('has a floating disk come after its caster with no fight on, once that one is more than 20 feet off', async () => {
    const { floor, board } = await laid('a..........', '...........', '...........');
    const hero = floor.piece('a');
    const [beat] = calls(board, hero, 'floating-disk') as Extract<Beat, { is: 'summon' }>[];
    const clock = TestBed.inject(AdventureClockService);
    const walksTo = (col: number): number => {
      hero.location = { ...hero.location, x: col * 50 };
      clock.walked(boards.read(floor.run)!);
      return floor.standing(pieceMarked(beat.as)!)[0];
    };
    clock.walked(boards.read(floor.run)!);
    const [first] = floor.standing(pieceMarked(beat.as)!);
    expect(walksTo(first + 4)).toBe(first);
    expect(walksTo(first + 8)).toBe(first + 4);
  });

  it('brings one called up in a fight into it, to act when it rolled to', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const order = board.cast.map(({ mark }) => mark);
    const fight: RunFight = {
      bands: ['G'],
      order,
      standing: [],
      who: order[0],
      round: 1,
      nth: 0,
      busy: false,
      ambush: false,
      sprung: false,
    };
    floor.run.fight = JSON.stringify(fight);
    const fighting = boards.read(floor.run)!;
    fighterOf(fighting, floor.piece('a')).initiative = 14;

    const [beat] = calls(fighting, floor.piece('a'), 'summon-dragon', fight) as Extract<Beat, { is: 'summon' }>[];

    expect(readRunFight(floor.run.fight)!.order).toEqual([...order, beat.as]);
    expect(Number(rulesFieldOf(pieceMarked(beat.as)!, 'order')!.value)).toBe(13.95);
    expect(boards.read(floor.run)!.battle.fighters.map(({ id }) => id)).toEqual([...order, beat.as]);
  });

  it('has a limb cut off a troll come in as a piece of its band, named for what it is', async () => {
    const floor = littleFloor(['a....G', '......', '......'], 'troll');
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    await boards.prepare(floor.run);
    const board = boards.read(floor.run)!;
    const troll = fighterOf(board, floor.piece('G'));
    troll.hp = 30;
    troll.harmed = { slashing: 15 };

    const beats = severLimbs(board.battle, () => 0.4);
    keepFighters(board.run, board.battle.fighters);
    stage.showAtOnce(board, beats);

    const beat = beats.find((one) => one.is === 'summon')!;
    const piece = pieceMarked(beat.as)!;
    expect(readRunBands(floor.run.bands)[0].pieces).toEqual([floor.piece('G').sceneKey, beat.as]);
    expect(piece.name).toBe('トロルの千切れた手足');
    const limb = boards.read(floor.run)!.cast.find(({ mark }) => mark === beat.as)!.fighter;
    expect(limb).toMatchObject({ side: 'foes', creature: { id: 'troll-limb' } });
    expect(limb.hp).toBe(limb.creature.hp);
  });

  it('puts one a foe calls up in the band of that foe, drawn and hidden from the party as the foes are', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const [beat] = calls(board, floor.piece('G'), 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];

    const piece = pieceMarked(beat.as)!;
    expect(readMarks(floor.run.allies)).toEqual([]);
    expect(readRunBands(floor.run.bands)[0].pieces).toEqual([floor.piece('G').sceneKey, beat.as]);
    expect(piece).toMatchObject({ partyIdentifier: foesOf(floor.run), isNpc: true });
    expect(boards.read(floor.run)!.cast.find(({ mark }) => mark === beat.as)).toMatchObject({
      ally: false,
      fighter: { side: 'foes' },
    });
  });

  it('takes one whose spell ends off the table with all that was kept of it, and tells of it by its name', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const [beat] = calls(board, hero, 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    const name = pieceMarked(beat.as)!.name;
    const now = boards.read(floor.run)!;
    const caster = fighterOf(now, hero);
    caster.holding = 'summon-dragon';
    said.length = 0;

    const beats = stopHolding(now.battle, caster);
    keepFighters(floor.run, now.battle.fighters);
    stage.showAtOnce(now, beats);

    expect(beats).toContainEqual({ is: 'vanish', who: beat.as });
    expect(pieceMarked(beat.as)).toBeUndefined();
    expect(readMarks(floor.run.allies)).toEqual([]);
    expect(readFightersKept(floor.run.fighters)[beat.as]).toBeUndefined();
    expect(said.join('\n')).toContain(name);
    expect(boards.read(floor.run)!.cast.map(({ mark }) => mark)).toEqual(board.cast.map(({ mark }) => mark));
  });

  it('has the time that goes by with no fight on end the spell of one called up', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const [beat] = calls(board, floor.piece('a'), 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    const clock = TestBed.inject(AdventureClockService);

    clock.pass(boards.read(floor.run)!, 599 * 6);
    expect(pieceMarked(beat.as)).toBeDefined();
    expect(readFightersKept(floor.run.fighters)[beat.as].effects![0].turns).toBe(1);

    clock.pass(boards.read(floor.run)!, 60, { fought: true });
    expect(pieceMarked(beat.as)).toBeDefined();

    clock.pass(boards.read(floor.run)!, 6);
    expect(pieceMarked(beat.as)).toBeUndefined();
    expect(readMarks(floor.run.allies)).toEqual([]);
  });

  it('has one that turns on its caster join the foes of the fight going on', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const [beat] = calls(board, floor.piece('a'), 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    const order = boards.read(floor.run)!.cast.map(({ mark }) => mark);
    floor.run.fight = JSON.stringify({ bands: ['G'], order, standing: [], who: '', round: 1, nth: 0, busy: false });

    stage.showAtOnce(boards.read(floor.run)!, [{ is: 'turnOn', who: beat.as }]);

    const piece = pieceMarked(beat.as)!;
    expect(readMarks(floor.run.allies)).toEqual([]);
    expect(readRunBands(floor.run.bands)[0].pieces).toContain(beat.as);
    expect(piece).toMatchObject({ partyIdentifier: foesOf(floor.run), isNpc: true, owner: '' });
  });

  it('has one that turns on its caster with no fight on be of a band of its own, for the party to come upon', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const [loose] = calls(board, floor.piece('a'), 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    stage.showAtOnce(boards.read(floor.run)!, [{ is: 'turnOn', who: loose.as }]);
    expect(readMarks(floor.run.allies)).toEqual([]);
    const [, band] = readRunBands(floor.run.bands);
    expect(band).toMatchObject({ pieces: [loose.as], roused: false, woken: true });
    expect(pieceMarked(loose.as)).toMatchObject({ partyIdentifier: foesOf(floor.run), isNpc: true });
    expect(readRunFight(floor.run.fight)).toBeNull();
  });

  /** Has somebody of the books come as something that happened on a board tells of it. */
  function comes(board: AdventureBoard, who: string, as: string, id: string, over: object): GameCharacter {
    const told = { is: 'summon' as const, who, as, called: { id }, name: id, at: 8, spell: 'x', initiative: 9 };
    stage.showAtOnce(board, [{ ...told, ...over }]);
    return pieceMarked(as)!;
  }

  it('has one that rises under nobody be a foe of a band of its own, whoever is about', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const piece = comes(board, 'nobody-here', 'ris', 'zombie', { wild: true, wakes: true });
    expect(readRunBands(floor.run.bands).map(({ pieces }) => pieces)).toEqual([[floor.piece('G').sceneKey], ['ris']]);
    expect(piece).toMatchObject({ partyIdentifier: foesOf(floor.run), isNpc: true, autoPlay: '' });
  });

  it('gives nobody of the party the turns of one drawn through a gate, whoever opened it', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    hero.owner = 'somebody';
    const piece = comes(board, hero.sceneKey, 'pla', 'planetar', { drawn: true });
    expect(readMarks(floor.run.allies)).toEqual(['pla']);
    expect(piece).toMatchObject({ partyIdentifier: heroesOf(floor.run), owner: '', autoPlay: '1' });
  });

  it('has one drawn through a gate change sides or go as it settles on that, played as the foes are', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const settles = (as: string, does: 'attacks' | 'helps' | 'leaves', over: object = {}) => {
      comes(boards.read(floor.run)!, hero.sceneKey, as, 'planetar', { drawn: true });
      stage.showAtOnce(board, [{ is: 'gated', who: as, by: hero.sceneKey, does, ...over }]);
      return pieceMarked(as);
    };
    expect(settles('one', 'leaves')).toBeUndefined();
    expect(settles('two', 'helps')).toMatchObject({ partyIdentifier: heroesOf(floor.run) });
    expect(settles('tri', 'attacks', { turns: true })).toMatchObject({
      partyIdentifier: foesOf(floor.run),
      autoPlay: '',
    });
    expect(readMarks(floor.run.allies)).toEqual(['two']);
    floor.piece('G').autoPlay = '0';
    expect(settles('fou', 'attacks', { turns: true })).toMatchObject({
      partyIdentifier: foesOf(floor.run),
      autoPlay: '0',
    });
  });

  it('draws one in another shape as that shape, reads it so, and draws it as itself again afterwards', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const own = { picture: pictureOf(hero), model: hero.modelIdentifier, size: hero.size };
    const bear = rulesShelf('5.2.1').monster('brown-bear');
    const fighter = fighterOf(board, hero);
    const hp = fighter.hp;

    const beats = shapeInto(fighter, bear, { name: 'polymorph', by: hero.sceneKey, held: true, turns: 600 }, '5.2.1');
    keepFighters(floor.run, board.battle.fighters);
    stage.showAtOnce(board, beats);

    expect(readShaped(floor.run.shaped)).toEqual({ [hero.sceneKey]: own });
    expect(pictureOf(hero)).not.toBe(own.picture);
    expect(hero.size).toBe(2);
    expect(said.join('\n')).toContain(board.words.creature(bear));

    const now = boards.read(floor.run)!;
    const shaped = fighterOf(now, hero);
    expect(shaped.creature).toMatchObject({ id: 'brown-bear', cr: fighter.unshaped!.cr });
    expect(shaped).toMatchObject({ hp, span: 2, form: { id: 'brown-bear', hp: bear.hp, maxHp: bear.hp } });
    expect(shaped.unshaped!.id).toBe(fighter.unshaped!.id);

    const back = dropEffects(shaped, (one) => one.shapes === true);
    keepFighters(floor.run, now.battle.fighters);
    stage.showAtOnce(now, back);

    expect(back).toEqual([{ is: 'shape', who: hero.sceneKey, name: 'polymorph', into: null }]);
    expect({ picture: pictureOf(hero), model: hero.modelIdentifier, size: hero.size }).toEqual(own);
    expect(floor.run.shaped).toBe('');
    expect(fighterOf(boards.read(floor.run)!, hero).form).toBeUndefined();
  });

  it('has a foe that looks like another drawn as one of the folk, its name hidden, till it is seen through', async () => {
    const { floor, board } = await laid('a.b..G', '......', '......');
    const foe = floor.piece('G');
    const own = { picture: pictureOf(foe), hidden: foe.hideName };
    const now = () => ({ picture: pictureOf(foe), hidden: foe.hideName });
    const fighter = fighterOf(board, foe);
    const lay = { name: 'disguise-self', from: foe.sceneKey, boon: { disguised: { dc: 14 } } };
    fighter.effects.push({ ...lay, madeOut: [] });
    keepFighters(floor.run, board.battle.fighters);
    const unmet = { ...board, seen: new Set<string>() };
    stage.showAtOnce(unmet, [{ is: 'boon', who: foe.sceneKey, name: 'disguise-self', on: true }]);
    expect(own.hidden).toBe(false);
    expect(now().picture).not.toBe(own.picture);
    expect([now().hidden, foe.size]).toEqual([true, 1]);
    expect(readShaped(floor.run.shaped)[foe.sceneKey].masked).toEqual({ hidden: false });

    fighter.effects.at(-1)!.madeOut!.push(floor.piece('b').sceneKey);
    const whom = foe.sceneKey;
    stage.showAtOnce(board, [{ is: 'seenThrough', who: floor.piece('b').sceneKey, whom, name: 'disguise-self' }]);
    expect(now()).toEqual(own);
    expect(floor.run.shaped).toBe('');
  });

  it('gives one that looks like another its name back as well, as the adventure ends', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const foe = floor.piece('G');
    const own = pictureOf(foe);
    fighterOf(board, foe).effects.push({ name: 'x', from: foe.sceneKey, boon: { disguised: { real: true } } });
    const unmet = { ...board, seen: new Set<string>() };
    stage.showAtOnce(unmet, [{ is: 'boon', who: foe.sceneKey, name: 'x', on: true }]);
    expect([pictureOf(foe) === own, foe.hideName]).toEqual([false, true]);
    TestBed.inject(AdventureCalledService).unshapeAll(floor.run);
    expect([pictureOf(foe), foe.hideName]).toEqual([own, false]);
  });

  it('leaves the name to be seen of one the party had met before it changed its looks', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const foe = floor.piece('G');
    const own = pictureOf(foe);
    fighterOf(board, foe).effects.push({ name: 'x', from: foe.sceneKey, boon: { disguised: { real: true } } });
    const met = { ...board, seen: new Set([foe.sceneKey]) };
    stage.showAtOnce(met, [{ is: 'boon', who: foe.sceneKey, name: 'x', on: true }]);
    expect([pictureOf(foe) === own, foe.hideName]).toEqual([false, false]);
    TestBed.inject(AdventureCalledService).unshapeAll(floor.run);
    expect([pictureOf(foe), foe.hideName]).toEqual([own, false]);
  });

  it('gives everybody the looks of their own back and takes those called up away as the adventure ends', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const own = pictureOf(hero);
    const [beat] = calls(board, hero, 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    const now = boards.read(floor.run)!;
    const bear = rulesShelf('5.2.1').monster('brown-bear');
    const beats = shapeInto(fighterOf(now, hero), bear, { name: 'polymorph', by: hero.sceneKey }, '5.2.1');
    keepFighters(floor.run, now.battle.fighters);
    stage.showAtOnce(now, beats);
    expect(pictureOf(hero)).not.toBe(own);

    TestBed.inject(AdventureCalledService).unshapeAll(floor.run);
    expect(pictureOf(hero)).toBe(own);
    expect(hero.size).toBe(1);

    TestBed.inject(AdventureBeginService).end(floor.run);
    expect(pieceMarked(beat.as)).toBeUndefined();
  });

  it('has the piece of one that grows take up as many cells as it does, and reads it so till it is over', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const grown = fighterOf(board, hero);
    const beats = grant(board.battle, grown, { grows: true }, { name: 'x', by: grown.id, turns: 10 }, () => 0.5);
    keepFighters(board.run, board.battle.fighters);
    stage.showAtOnce(board, beats);
    expect(hero.size).toBe(2);

    const read = fighterOf(boards.read(floor.run)!, hero);
    expect([read.span, read.creature.size]).toEqual([2, 'large']);
    stage.showAtOnce(
      board,
      dropEffects(grown, ({ boon }) => boon?.grows !== undefined)
    );
    expect(hero.size).toBe(1);
  });

  it('does nothing for one in its own shape that is told to take it back', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const own = pictureOf(hero);
    stage.showAtOnce(board, unshape(fighterOf(board, hero), 'polymorph'));
    stage.showAtOnce(board, [{ is: 'shape', who: hero.sceneKey, name: 'polymorph', into: null }]);
    expect(pictureOf(hero)).toBe(own);
    expect(floor.run.shaped).toBe('');
  });
});
