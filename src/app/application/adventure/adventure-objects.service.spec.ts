import { TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import { keepFighters } from '@axe/domain/adventure/run-board';
import { readRoused } from '@axe/domain/adventure/run-objects';
import { changeRunOptions, readMarks } from '@axe/domain/adventure/run-records';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { hurt, inflict } from '@axe/domain/rules5e/harm';
import type { HitEffect } from '@axe/domain/rules5e/rules-data';
import { letDown } from '@axe/domain/rules5e/standing-settle';
import { callUp } from '@axe/domain/rules5e/summons';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { mapModelOf } from '@axe/testing/map-models';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { savedAttributes } from '@axe/testing/saved-attributes';

const SPELL = 'animate-objects';

/** Reads a block written out as a browser does, happy-dom taking no element with a dotted name among its attributes. */
function readBlock(xml: string): Terrain {
  const [, written, inner] = /^<terrain([^>]*)>(.*)<\/terrain>$/s.exec(xml)!;
  const made = new Terrain();
  const named = [...written.matchAll(/ ([\w.]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]);
  made.parseAttributes(savedAttributes(Object.fromEntries(named)));
  made.initialize();
  made.parseInnerXml(xml2element(`<terrain>${inner}</terrain>`)!);
  return made;
}

describe('AdventureObjectsService', () => {
  let boards: AdventureBoardService;
  let store: ObjectStore;
  let floor: LittleFloor;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    boards = TestBed.inject(AdventureBoardService);
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
    const serializer = ObjectSerializer.instance;
    const parse = serializer.parseXml.bind(serializer);
    vi.spyOn(serializer, 'parseXml').mockImplementation((xml) =>
      typeof xml === 'string' ? readBlock(xml) : parse(xml)
    );
    floor = littleFloor(['a.$....G', '........', '........', '........']);
    floor.run.options = changeRunOptions('', { pace: 'instant' });
    chest().modelIdentifier = mapModelOf('prop_treasureChest');
    await boards.prepare(floor.run);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    GameObject.watcher = null;
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  const chest = (): Terrain => floor.table.terrains.find(({ name }) => name === '物')!;
  const standing = () => floor.table.terrains.map(({ location }) => [location.x / 50, location.y / 50]);
  const things = () => readRunThings(floor.run.things).map(({ id, x, y }) => [id, x, y]);
  const board = (): AdventureBoard => boards.read(floor.run)!;
  const pieceMarked = (mark: string): GameCharacter | undefined =>
    store.getObjects<GameCharacter>(GameCharacter).find(({ sceneKey }) => sceneKey === mark);

  /** Sets a table of wood down that has nothing in it. */
  function setTable(col: number, row: number): Terrain {
    const made = Terrain.create('机', 1, 1, 1, '', '');
    made.location = { name: 'table', x: col * 50, y: row * 50 };
    made.modelIdentifier = mapModelOf('prop_tableWood');
    floor.table.appendChild(made);
    return made;
  }

  /** Writes down what a board has come to, and shows what happened on the table. */
  function show(now: AdventureBoard, beats: readonly Beat[]): void {
    keepFighters(floor.run, now.battle.fighters);
    TestBed.inject(AdventureStageService).showAtOnce(now, beats);
  }

  /** Has the hero put life into what stands at a cell, and gives back the mark that goes about by. */
  function rouse(at: number): string {
    const spell = rulesShelf('5.2.1').spellOf(SPELL)!;
    const cast: SpellCast = { spell, known: { spell: SPELL }, level: 5, dc: 15, bonus: 7, plus: 1 };
    const now = board();
    const caster = now.cast.find(({ mark }) => mark === floor.piece('a').sceneKey)!.fighter;
    caster.holding = SPELL;
    const beats = callUp(now.battle, caster, cast, at, () => 0.4);
    show(now, beats);
    return beats.flatMap((beat) => (beat.is === 'summon' ? [beat.as] : []))[0];
  }

  /** Has the spell end, one of those it had live having come to some harm and stood elsewhere before that. */
  function end(mark: string, { harm = 0, to }: { harm?: number; to?: readonly [number, number] } = {}): void {
    const piece = pieceMarked(mark)!;
    if (to) piece.location = { ...piece.location, x: to[0] * 50, y: to[1] * 50 };
    const now = board();
    const [caster, one] = [floor.piece('a').sceneKey, mark].map(
      (id): Fighter => now.cast.find((each) => each.mark === id)!.fighter
    );
    const hit = harm > 0 ? hurt(now.battle, one, [{ amount: harm, type: 'force' }], { name: 'x' }, () => 0.5) : [];
    show(now, [...hit, ...letDown(now.battle, caster, () => 0.5)]);
  }

  it('takes a thing off the table for as long as it goes about, as a piece drawn as it was', () => {
    const mark = rouse(2);
    expect([standing(), things()]).toEqual([[], []]);
    expect(pieceMarked(mark)).toMatchObject({ modelIdentifier: mapModelOf('prop_treasureChest') });
    expect(floor.standing(pieceMarked(mark)!)).toEqual([2, 0]);
    expect(readMarks(floor.run.allies)).toEqual([mark]);
    expect(Object.keys(readRoused(floor.run.roused).out)).toEqual([mark]);
    expect(board().battle.objects).toEqual([]);
  });

  it('has it stand where it came to, with what was in it, as the life goes out of it', () => {
    const mark = rouse(2);
    end(mark, { to: [5, 2] });
    expect([standing(), things()]).toEqual([[[5, 2]], [['t0', 5, 2]]]);
    expect(chest()).toMatchObject({ modelIdentifier: mapModelOf('prop_treasureChest') });
    expect(pieceMarked(mark)).toBeUndefined();
    expect(floor.run.roused).toBe('');
    expect(board().battle.objects!.map(({ kind, at }) => [kind, at])).toEqual([['treasureChest', 21]]);
  });

  it('keeps the harm one came to beyond its life where nothing is in it, and has nothing left of one broken by that', () => {
    chest().destroy();
    floor.run.things = '';
    setTable(3, 1);
    const mark = rouse(11);
    end(mark, { harm: 15 });
    expect(standing()).toEqual([[3, 1]]);
    expect(board().battle.objects!.map(({ kind, harm }) => [kind, harm])).toEqual([['tableWood', 5]]);
    const again = rouse(11);
    end(again, { harm: 23 });
    expect([standing(), floor.run.roused]).toEqual([[], '']);
  });

  describe('trees that go about', () => {
    const TREES = 'animate-trees';

    /** Sets a tree down a cell across that stands over anybody. */
    function plant(col: number, row: number): Terrain {
      const made = Terrain.create('木', 1, 1, 3, '', '');
      made.location = { name: 'table', x: col * 50, y: row * 50 };
      made.modelIdentifier = mapModelOf('tree_oak');
      floor.table.appendChild(made);
      return made;
    }

    const treesOf = () => board().battle.ground.trees?.map(({ at }) => at);
    const isBarred = (at: number): boolean => groundIs(board().battle.ground, at, GROUND.solid);

    /** Has the hero wake the tree at a cell, as a treant does, and gives back the mark that goes about by. */
    function wake(at: number): string {
      const spell = rulesShelf('5.2.1').spellOf(TREES)!;
      const cast: SpellCast = { spell, known: { spell: TREES }, level: 0, dc: 15, bonus: 7, plus: 1 };
      const now = board();
      const caster = now.cast.find(({ mark }) => mark === floor.piece('a').sceneKey)!.fighter;
      const beats = callUp(now.battle, caster, cast, at, () => 0.4);
      show(now, beats);
      return beats.flatMap((beat) => (beat.is === 'summon' ? [beat.as] : []))[0];
    }

    beforeEach(() => {
      chest().destroy();
      floor.run.things = '';
      plant(3, 1);
    });

    it('leave where they stood free, a piece drawn as the tree in place of it', () => {
      expect([treesOf(), isBarred(11)]).toEqual([[11], true]);
      const mark = wake(11);
      expect([standing(), treesOf(), isBarred(11)]).toEqual([[], [], false]);
      expect(pieceMarked(mark)).toMatchObject({ modelIdentifier: mapModelOf('tree_oak') });
      expect(floor.standing(pieceMarked(mark)!)).toEqual([3, 1]);
    });

    it('take root where they came to, whatever harm they came to', () => {
      const mark = wake(11);
      const piece = pieceMarked(mark)!;
      piece.location = { ...piece.location, x: 5 * 50, y: 2 * 50 };
      const now = board();
      const [caster, tree] = [floor.piece('a').sceneKey, mark].map(
        (id): Fighter => now.cast.find((each) => each.mark === id)!.fighter
      );
      const hit = hurt(now.battle, tree, [{ amount: 500, type: 'force' }], { name: 'x' }, () => 0.5);
      show(now, [...hit, ...letDown(now.battle, caster, () => 0.5)]);
      expect([standing(), treesOf(), isBarred(21)]).toEqual([[[5, 2]], [21], true]);
      expect([pieceMarked(mark), floor.run.roused]).toEqual([undefined, '']);
    });

    it('leave nothing to take root where one is turned to dust', () => {
      const mark = wake(11);
      const now = board();
      const [caster, tree] = [floor.piece('a').sceneKey, mark].map(
        (id): Fighter => now.cast.find((each) => each.mark === id)!.fighter
      );
      const dusted: HitEffect = { damage: [{ dice: '500d4', type: 'force' }], dusts: true };
      show(
        now,
        inflict(now.battle, caster, tree, dusted, { name: 'x', by: caster.id }, {}, () => 0.5)
      );
      expect([standing(), treesOf(), isBarred(11)]).toEqual([[], [], false]);
      expect([pieceMarked(mark), floor.run.roused]).toEqual([undefined, '']);
    });
  });

  it('has everything stand again as the adventure ends', () => {
    const mark = rouse(2);
    TestBed.inject(AdventureBeginService).end(floor.run);
    expect([pieceMarked(mark), standing()]).toEqual([undefined, [[2, 0]]]);
  });
});
