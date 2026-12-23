import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureCalledService } from '@axe/application/adventure/adventure-called.service';
import { AdventureGrowthService } from '@axe/application/adventure/adventure-growth.service';
import { makeCreaturePiece } from '@axe/application/adventure/adventure-sheet';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureTurnService } from '@axe/application/adventure/adventure-turn.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { keepFighters } from '@axe/domain/adventure/run-board';
import { changeRunOptions, readRunBands, readRunFight, readShaped } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { changeInto } from '@axe/domain/rules5e/changing';
import { possess } from '@axe/domain/rules5e/possessing';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import { splitApart } from '@axe/domain/rules5e/splitting';
import {
  ADVENTURE_PROVIDERS,
  floorInFight,
  type LittleFloor,
  littleFloor,
  piecesOf,
  shelfOf,
} from '@axe/testing/adventure-room';
import { rulesNames } from '@axe/testing/rules5e-fights';

describe('the pieces of those that take other shapes and those that split', () => {
  let boards: AdventureBoardService;
  let stage: AdventureStageService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    boards = TestBed.inject(AdventureBoardService);
    stage = TestBed.inject(AdventureStageService);
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    GameObject.watcher = null;
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(rows: readonly string[], foe: string): Promise<LittleFloor> {
    const floor = littleFloor(rows, foe);
    floor.run.options = changeRunOptions('', { pace: 'instant', foeLook: 'pictures' });
    await boards.prepare(floor.run);
    return floor;
  }

  /** Has a foe do something on the board as it is now, written down and shown as a thing done is. */
  function doing(floor: LittleFloor, done: (board: AdventureBoard, foe: Fighter) => readonly Beat[]): readonly Beat[] {
    const board = boards.read(floor.run)!;
    const foe = board.battle.fighters.find(({ id }) => id === floor.piece('G').sceneKey)!;
    const beats = done(board, foe);
    keepFighters(board.run, board.battle.fighters);
    stage.showAtOnce(board, beats);
    return beats;
  }

  const looksOf = (piece: GameCharacter) => ({
    picture: `${piece.imageDataElement!.getFirstElementByName('imageIdentifier')!.value}`,
    model: piece.modelIdentifier,
    size: piece.size,
  });
  const foeOf = (floor: LittleFloor) =>
    boards.read(floor.run)!.cast.find(({ mark }) => mark === floor.piece('G').sceneKey)!.fighter;

  it('draws a vampire as the bat it has become, as small as that is, and as itself once it is back', async () => {
    const floor = await laid(['a....G'], 'vampire');
    const own = looksOf(floor.piece('G'));

    doing(floor, ({ battle }, foe) => changeInto(battle, foe, 'bat'));
    const bat = looksOf(floor.piece('G'));
    expect([bat.size, bat.picture !== own.picture || bat.model !== own.model]).toEqual([1, true]);
    expect(readShaped(floor.run.shaped)[floor.piece('G').sceneKey]).toEqual(own);
    expect(foeOf(floor)).toMatchObject({ shift: 'bat', creature: { size: 'tiny' } });

    doing(floor, ({ battle }, foe) => changeInto(battle, foe, 'mist'));
    expect(readShaped(floor.run.shaped)[floor.piece('G').sceneKey]).toEqual(own);
    expect(looksOf(floor.piece('G'))).not.toEqual(bat);

    doing(floor, ({ battle }, foe) => changeInto(battle, foe, TRUE_SHAPE));
    expect(looksOf(floor.piece('G'))).toEqual(own);
    expect([floor.run.shaped, foeOf(floor).shift]).toEqual(['', undefined]);
  });

  it('takes up as many cells as a shape of its own does, drawn as it is where that looks like nothing else', async () => {
    const floor = await laid(['a......', '....G..', '.......', '.......'], 'weretiger');
    const met = looksOf(floor.piece('G'));
    expect(met.size).toBe(2);

    doing(floor, ({ battle }, foe) => changeInto(battle, foe, TRUE_SHAPE));
    expect(looksOf(floor.piece('G')).size).toBe(1);
    expect(looksOf(floor.piece('G'))).not.toMatchObject({ picture: met.picture, model: met.model });

    doing(floor, ({ battle }, foe) => changeInto(battle, foe, 'hybrid'));
    expect(looksOf(floor.piece('G'))).toEqual(met);
  });

  it('is written a sheet in the shape it is met in, as large as it is there', () => {
    const t = TestBed.inject(TRANSLATE_FN);
    const shelf = shelfOf('5.2.1');
    const words = new RulesWords(t, rulesNames(), shelf.spellOf);
    const sizeOf = (monster: string): number => {
      const key = { edition: '5.2.1', monster } as const;
      return makeCreaturePiece(shelf.creatureOf(key)!, { key, name: '', imageIdentifier: '', t, words }).size;
    };
    expect(['weretiger', 'wererat', 'vampire', 'oni'].map(sizeOf)).toEqual([2, 1, 1, 2]);
  });

  describe('a pudding that splits', () => {
    const ROWS = ['a........', '.........', '.....G...', '.........', '.........'];
    const split = (floor: LittleFloor, hp: number) =>
      doing(floor, ({ battle }, foe) => {
        foe.hp = hp;
        return splitApart(battle, foe, { kinds: ['slashing'], had: hp + 5 }, () => 0.4);
      });

    it('leaves two pieces of the size below in the same band, each with half of what it had', async () => {
      const floor = await laid(ROWS, 'black-pudding');
      const { as } = split(floor, 41).find((beat) => beat.is === 'splits') as Extract<Beat, { is: 'splits' }>;
      const [first, second] = [floor.piece('G'), piecesOf([as])[0]];
      expect(readRunBands(floor.run.bands)).toMatchObject([{ id: 'G', pieces: [first.sceneKey, as], halves: [as] }]);
      for (const piece of [first, second]) {
        const field = rulesFieldOf(piece, 'hp')!;
        expect([Number(field.currentValue), Number(field.value), piece.size]).toEqual([20, 20, 1]);
      }
      expect(second.location).not.toEqual(first.location);
      const both = boards.read(floor.run)!.cast.filter(({ band }) => band);
      expect(both.map(({ fighter }) => [fighter.hp, fighter.maxHp, fighter.creature.size, fighter.side])).toEqual([
        [20, 20, 'medium', 'foes'],
        [20, 20, 'medium', 'foes'],
      ]);
    });

    it('shows what each has left as it is seen to split', async () => {
      const floor = await laid(ROWS, 'black-pudding');
      const who = floor.piece('G').sceneKey;
      const beat: Beat = { is: 'splits', who, as: 'x', name: 'Split', size: 'medium', hp: 20 };
      TestBed.inject(AdventureCalledService).come(boards.read(floor.run)!, beat);
      const field = rulesFieldOf(floor.piece('G'), 'hp')!;
      expect([Number(field.currentValue), Number(field.value), floor.piece('G').size]).toEqual([20, 20, 1]);
    });

    it('is worth no more to the party than the one it was, however often it splits', async () => {
      const worthOf = async (times: number): Promise<number> => {
        const floor = await laid(ROWS, 'black-pudding');
        for (let time = 0; time < times; time++) split(floor, 40);
        expect(readRunBands(floor.run.bands)[0].pieces).toHaveLength(1 + times);
        TestBed.inject(AdventureGrowthService).reward(boards.read(floor.run)!, ['G']);
        const { xp } = floor.run;
        for (const object of store.getObjects()) store.remove(object);
        store.clearDeleteHistory();
        return Number(xp);
      };
      expect([await worthOf(0), await worthOf(1), await worthOf(2)]).toEqual([1100, 1100, 1100]);
    });
  });

  it('has a ghost left to itself act in the body it is in, on its own turn, and that body do nothing on its own', async () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const floor = await floorInFight(['ab....G'], 'G', { foes: { G: 'ghost' } });
    const { battle } = boards.read(floor.run)!;
    const by = (letter: string) => battle.fighters.find(({ id }) => id === floor.piece(letter).sceneKey)!;
    possess(battle, by('G'), by('a'), { name: 'Possession' });
    keepFighters(floor.run, battle.fighters);
    const shown: Beat[] = [];
    const show = stage.show.bind(stage);
    vi.spyOn(stage, 'show').mockImplementation((board, beats) => {
      shown.push(...beats);
      return show(board, beats);
    });
    floor.piece('G').autoPlay = '';
    await TestBed.inject(AdventureTurnService).play(floor.run);

    const [a, b] = [floor.piece('a').sceneKey, floor.piece('b').sceneKey];
    expect(shown).toContainEqual(expect.objectContaining({ is: 'attack', who: a, target: b }));
    expect(shown.some((beat) => beat.is === 'attack' && beat.who === floor.piece('G').sceneKey)).toBe(false);
    expect(readRunFight(floor.run.fight)!.who).toBe(b);
  });
});
