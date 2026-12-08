import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import {
  FIRST_TABLE,
  makeDefaultTable,
  makeDefaultTabletopObjects,
  SAMPLE_PARTIES,
  SAMPLE_PIECES,
} from '@axe/application/tabletop/tabletop-default-setup';
import { TUTORIAL_PARTS } from '@axe/application/tabletop/tutorial-board';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { groundFieldOn } from '@axe/domain/tabletop/ground/ground-field';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { boardSurfaceOf } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import {
  clearToBlankTable,
  mayPutAwayTutorial,
  putAwayTutorial,
} from '@axe/features/tabletop/tutorial/put-away-tutorial';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** The boards, whose service reads what stands on a board off the whole room, so no kind is left behind. */
function boardsOf(): WhiteBoardService {
  return TestBed.inject(WhiteBoardService);
}

describe('putting the first table’s tutorial away', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    makeDefaultTable(ImageStorage.instance);
    makeDefaultTabletopObjects(ImageStorage.instance, (key) => key);
  });

  it('takes every one of the tutorial’s things off the table, and answers how many', () => {
    expect(putAwayTutorial(boardsOf(), ObjectStore.instance)).toBe(TUTORIAL_PARTS.length);

    for (const identifier of TUTORIAL_PARTS) expect(ObjectStore.instance.get(identifier), identifier).toBeNull();
  });

  it('leaves the sample pieces to be played with', () => {
    const pieces = ObjectStore.instance.getObjects<GameCharacter>(GameCharacter).length;

    putAwayTutorial(boardsOf(), ObjectStore.instance);

    expect(ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)).toHaveLength(pieces);
  });

  it('puts a piece set on the welcome board back on the table where it appeared to be', () => {
    const board = ObjectStore.instance.get('tutorialBoard')!;
    const piece = ObjectStore.instance.get<GameCharacter>('testCharacter_1')!;
    piece.location = { name: 'table', surface: board.identifier, x: 30, y: 40 };
    const boardAt = { ...(board as unknown as { location: { x: number; y: number } }).location };

    putAwayTutorial(boardsOf(), ObjectStore.instance);

    expect(boardSurfaceOf(piece)).toBe('');
    expect(piece.location.x).toBe(boardAt.x + 30);
    expect(piece.location.y).toBe(boardAt.y + 40);
  });

  it('puts a coin and a light of the room’s own set on the welcome board back on the table too', () => {
    const board = ObjectStore.instance.get<WhiteBoard>('tutorialBoard')!;
    const coin = Coin.create('coin');
    coin.location = { name: 'table', surface: board.identifier, x: 30, y: 40 };
    const light = LightSource.create('light');
    light.location = { name: 'table', surface: board.identifier, x: 10, y: 20 };
    const boardAt = { ...board.location };

    putAwayTutorial(boardsOf(), ObjectStore.instance);

    expect([boardSurfaceOf(coin), coin.location.x, coin.location.y]).toEqual(['', boardAt.x + 30, boardAt.y + 40]);
    expect([boardSurfaceOf(light), light.location.x, light.location.y]).toEqual(['', boardAt.x + 10, boardAt.y + 20]);
  });

  it('takes nothing away while a board holds a piece this seat may not handle, which it would have to move', () => {
    const board = ObjectStore.instance.get('tutorialBoard')!;
    const piece = ObjectStore.instance.get<GameCharacter>('testCharacter_1')!;
    piece.location = { name: 'table', surface: board.identifier, x: 30, y: 40 };
    const handles = vi
      .spyOn(TestBed.inject(RolePermissionService), 'canHandle')
      .mockImplementation((object) => object !== piece);
    onTestFinished(() => handles.mockRestore());

    expect(mayPutAwayTutorial(boardsOf(), ObjectStore.instance)).toBe(false);
    expect(putAwayTutorial(boardsOf(), ObjectStore.instance)).toBe(0);
    clearToBlankTable(boardsOf(), ObjectStore.instance);

    expect(ObjectStore.instance.get('tutorialBoard')).toBe(board);
    expect(ObjectStore.instance.get(SAMPLE_PIECES[0])).not.toBeNull();
    expect([boardSurfaceOf(piece), piece.location.x, piece.location.y]).toEqual([board.identifier, 30, 40]);
  });

  it('takes away only what is left, once some of it has gone already', () => {
    ObjectStore.instance.get('tutorialCoin')!.destroy();

    expect(putAwayTutorial(boardsOf(), ObjectStore.instance)).toBe(TUTORIAL_PARTS.length - 1);
    expect(putAwayTutorial(boardsOf(), ObjectStore.instance)).toBe(0);
  });

  describe('clearing the first table down to a blank one', () => {
    it('takes away the tutorial, the sample pieces and their parties', () => {
      clearToBlankTable(boardsOf(), ObjectStore.instance);

      for (const identifier of [...TUTORIAL_PARTS, ...SAMPLE_PIECES, ...SAMPLE_PARTIES]) {
        expect(ObjectStore.instance.get(identifier), identifier).toBeNull();
      }
    });

    it('leaves the table with no picture and its grid shown, as a new table is made', () => {
      clearToBlankTable(boardsOf(), ObjectStore.instance);
      const table = ObjectStore.instance.get<GameTable>(FIRST_TABLE)!;

      expect(table.imageIdentifier).toBe(ImageFile.Empty.identifier);
      expect(table.gridShow).toBe(true);
    });

    it('lays the step the monsters stood on flat again', () => {
      const table = ObjectStore.instance.get<GameTable>(FIRST_TABLE)!;
      expect(groundSurfaceOf(groundFieldOn(table)!.readChunks()).isFlat).toBe(false);

      clearToBlankTable(boardsOf(), ObjectStore.instance);

      expect(groundSurfaceOf(groundFieldOn(table)!.readChunks()).isFlat).toBe(true);
    });

    it('leaves what was made on the table since', () => {
      const made = new GameCharacter();
      made.initialize();

      clearToBlankTable(boardsOf(), ObjectStore.instance);

      expect(ObjectStore.instance.get(made.identifier)).toBe(made);
      made.destroy();
    });
  });
});
