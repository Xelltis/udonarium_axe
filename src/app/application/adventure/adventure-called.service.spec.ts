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
import { shapeInto } from '@axe/domain/rules5e/shapes';
import { callUp } from '@axe/domain/rules5e/summons';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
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
    const { floor, board } = await laid('a....G', '......', '......');
    const first = calls(board, floor.piece('a'), 'animate-dead') as Extract<Beat, { is: 'summon' }>[];
    const second = calls(boards.read(floor.run)!, floor.piece('a'), 'animate-dead') as Extract<
      Beat,
      { is: 'summon' }
    >[];
    const names = [...first, ...second].map(({ as }) => pieceMarked(as)!.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names[1]).toBe(`${names[0]} 2`);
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
    expect(Number(rulesFieldOf(pieceMarked(beat.as)!, 'order')!.value)).toBe(13.5);
    expect(boards.read(floor.run)!.battle.fighters.map(({ id }) => id)).toEqual([...order, beat.as]);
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

    clock.pass(boards.read(floor.run)!, 60, { wears: false });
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

  it('takes one that turns on its caster away where there is no fight for it to join', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const [loose] = calls(board, floor.piece('a'), 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    stage.showAtOnce(boards.read(floor.run)!, [{ is: 'turnOn', who: loose.as }]);
    expect(pieceMarked(loose.as)).toBeUndefined();
    expect(readMarks(floor.run.allies)).toEqual([]);
  });

  it('draws one in another shape as that shape, reads it so, and draws it as itself again afterwards', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const own = { picture: pictureOf(hero), model: hero.modelIdentifier, size: hero.size };
    const bear = rulesShelf('5.2.1').monster('brown-bear');
    const fighter = fighterOf(board, hero);
    const hp = fighter.hp;

    const beats = shapeInto(fighter, bear, { name: 'polymorph', by: hero.sceneKey, held: true, turns: 600 });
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

  it('gives everybody the looks of their own back and takes those called up away as the adventure ends', async () => {
    const { floor, board } = await laid('a....G', '......', '......');
    const hero = floor.piece('a');
    const own = pictureOf(hero);
    const [beat] = calls(board, hero, 'summon-dragon') as Extract<Beat, { is: 'summon' }>[];
    const now = boards.read(floor.run)!;
    const bear = rulesShelf('5.2.1').monster('brown-bear');
    const beats = shapeInto(fighterOf(now, hero), bear, { name: 'polymorph', by: hero.sceneKey });
    keepFighters(floor.run, now.battle.fighters);
    stage.showAtOnce(now, beats);
    expect(pictureOf(hero)).not.toBe(own);

    TestBed.inject(AdventureCalledService).unshapeAll(floor.run);
    expect(pictureOf(hero)).toBe(own);
    expect(hero.size).toBe(1);

    TestBed.inject(AdventureBeginService).end(floor.run);
    expect(pieceMarked(beat.as)).toBeUndefined();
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
