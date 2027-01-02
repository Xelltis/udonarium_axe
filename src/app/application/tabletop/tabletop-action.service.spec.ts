import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { getDiceMenuItems, TRUMP_BACK_IMAGE_PATH } from '@axe/application/tabletop/tabletop-action-helpers';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { forgetSealedFace } from '@axe/core/storage/sealed-faces';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card, CardState } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ImageTag } from '@axe/domain/media/image-tag';
import { ImageTagLock } from '@axe/domain/media/image-tag-lock';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { MAX_BOARD_PITCH } from '@axe/domain/tabletop/white-board';
import { lookBy } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('TabletopActionService', () => {
  let service: TabletopActionService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(TabletopActionService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('createTextNote()', () => {
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
    });

    afterEach(() => {
      table.destroy();
    });

    it('lays a newly created note flat in 2D mode', () => {
      table.mode2d = true;
      const note = service.createTextNote({ x: 0, y: 0, z: 0 });

      expect(note.isUpright).toBe(false);
      note.destroy();
    });

    it('keeps a newly created note upright outside 2D mode', () => {
      table.mode2d = false;
      const note = service.createTextNote({ x: 0, y: 0, z: 0 });

      expect(note.isUpright).toBe(true);
      note.destroy();
    });

    it('lays a note flat where the writer alone is looking straight down', () => {
      table.mode2d = false;
      lookBy('flat');
      const note = service.createTextNote({ x: 0, y: 0, z: 0 });

      expect(note.isUpright).toBe(false);
      note.destroy();
    });
  });

  describe('createTrump()', () => {
    it('makes every card with nothing written on its back, and no element kept for it', () => {
      const stack = service.createTrump({ x: 100, y: 120, z: 0 });
      try {
        expect(stack.cards).toHaveLength(54);
        expect(stack.cards.every((card) => card.backText === '')).toBe(true);
        expect(stack.cards.some((card) => card.commonDataElement?.getFirstElementByName('backtext'))).toBe(false);
      } finally {
        stack.destroy();
      }
    });
  });

  describe('createBlankCard()', () => {
    it('creates a standalone card with the blank face at the clicked position', () => {
      const card = service.createBlankCard({ x: 100, y: 120, z: 3 });

      expect(card instanceof Card).toBe(true);
      expect(card.location.x).toBe(75);
      expect(card.location.y).toBe(95);
      expect(card.posZ).toBe(3);
      expect(card.state).toBe(CardState.FRONT);
      expect(card.owner).toBe('');
      expect(card.frontImage?.url).toContain('blank_card.webp');
      expect(card.backImage?.url).toBe(TRUMP_BACK_IMAGE_PATH);
      expect(card.imageFile.url).toContain('blank_card.webp');
    });
  });

  describe('on a table whose cells are larger than the default', () => {
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.gridSize = 100;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
    });

    afterEach(() => {
      table.destroy();
    });

    it('puts a new piece half of that cell back, so it sits under the point asked', () => {
      const card = service.createBlankCard({ x: 300, y: 400, z: 0 });
      const character = service.createGameCharacter({ x: 300, y: 400, z: 0 });

      expect([card.location.x, card.location.y]).toEqual([250, 350]);
      expect([character.location.x, character.location.y]).toEqual([250, 350]);
    });

    it('lays several dice a cell and its gap apart', () => {
      const dice = service.createDiceSymbols({ x: 300, y: 400, z: 0 }, getDiceMenuItems()[1], 2, {});

      expect(dice.map((die) => [die.location.x, die.location.y])).toEqual([
        [250, 350],
        [360, 350],
      ]);
    });

    it('seals the dice it keeps to their maker where asked, on a face nobody knows, and only those it keeps', () => {
      vi.spyOn(PeerCursor, 'myUserId', 'get').mockReturnValue('me');
      vi.spyOn(Math, 'random').mockReturnValue(0.99);
      const item = getDiceMenuItems()[1];

      const [kept] = service.createDiceSymbols({ x: 300, y: 400, z: 0 }, item, 1, { hiddenToOthers: true });
      const [sealed] = service.createDiceSymbols({ x: 300, y: 400, z: 0 }, item, 1, {
        hiddenToOthers: true,
        sealed: true,
      });
      const [open] = service.createDiceSymbols({ x: 300, y: 400, z: 0 }, item, 1, { sealed: true });

      expect([kept.owner, kept.isSealed]).toEqual(['me', false]);
      expect([sealed.owner, sealed.isSealed, sealed.sentFace]).toEqual(['me', true, '']);
      expect(sealed.face).toBe(sealed.faces.at(-1));
      expect(kept.face).toBe(kept.faces[0]);
      expect([open.owner, open.isSealed]).toEqual(['', false]);
      for (const die of [kept, sealed, open]) {
        forgetSealedFace(die.identifier);
        die.destroy();
      }
    });
  });

  describe('createWhiteBoard()', () => {
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.width = 20;
      table.height = 15;
      table.gridSize = 50;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
    });

    afterEach(() => {
      table.destroy();
    });

    it('puts a board up standing, the size of the table it stands behind', () => {
      const board = service.createWhiteBoard({ x: 300, y: 400, z: 0 });

      // Laid flat over the middle of the table it would cover the thing everyone is looking at.
      expect(board.pitch).toBe(MAX_BOARD_PITCH);
      expect(board.width).toBe(table.width);
      expect(board.height).toBe(table.height);
    });

    it('stands it a square clear of the north edge, whatever was clicked', () => {
      const board = service.createWhiteBoard({ x: 300, y: 400, z: 0 });
      const grid = table.gridSize;

      // Standing, it hinges on its bottom edge, so that edge is the square north of the table.
      expect(board.location.x).toBe(0);
      expect(board.location.y + board.height * grid).toBe(-grid);
    });

    it('belongs to its table, so clearing the table clears it', () => {
      const board = service.createWhiteBoard({ x: 0, y: 0, z: 0 });

      expect(table.whiteBoards.map((entry) => entry.identifier)).toContain(board.identifier);
    });

    it('sets a second board down beside the first rather than on top of it', () => {
      const first = service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      const second = service.createWhiteBoard({ x: 0, y: 0, z: 0 });

      expect(second.location.x).not.toBe(first.location.x);
      expect(table.whiteBoards).toHaveLength(2);
    });

    it('sets a board down beside one of another table set on every table', () => {
      const elsewhere = new GameTable();
      elsewhere.initialize();
      onTestFinished(() => elsewhere.destroy());
      const first = service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      first.standsOnEveryTable = true;
      elsewhere.appendChild(first);

      const second = service.createWhiteBoard({ x: 0, y: 0, z: 0 });

      expect(second.location.x).not.toBe(first.location.x);
    });

    it('lines them up along the same edge, a board width and a square apart', () => {
      service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      const second = service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      const third = service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      const step = table.width * table.gridSize + table.gridSize;

      expect(second.location.x).toBe(step);
      expect(third.location.x).toBe(step * 2);
      expect(new Set([second.location.y, third.location.y]).size).toBe(1);
    });

    it('fills a gap left by a board that has been taken away', () => {
      const first = service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      service.createWhiteBoard({ x: 0, y: 0, z: 0 });
      first.destroy();

      expect(service.createWhiteBoard({ x: 0, y: 0, z: 0 }).location.x).toBe(0);
    });
  });

  describe('gatherParty()', () => {
    const position = { x: 225, y: 225, z: 0 };
    let table: GameTable;
    const made: (Party | GameCharacter)[] = [];
    const wasMe = PeerCursor.myCursor;

    beforeEach(() => {
      table = new GameTable();
      table.width = 10;
      table.height = 10;
      table.gridSize = 50;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      PeerCursor.myCursor = { userId: 'gm', role: PeerRole.GameMaster, isGameMaster: true } as PeerCursor;
    });

    afterEach(() => {
      PeerCursor.myCursor = wasMe;
      for (const object of made.splice(0)) object.destroy();
      table.destroy();
    });

    const makeParty = (name: string): Party => {
      const party = new Party();
      party.name = name;
      party.initialize();
      made.push(party);
      return party;
    };

    const makeMember = (party: Party | null, name: string, onTable = true): GameCharacter => {
      const character = GameCharacter.create(name, 1, '');
      character.partyIdentifier = party?.identifier ?? '';
      character.setLocation(onTable ? 'table' : 'graveyard');
      character.location.x = 0;
      character.location.y = 0;
      made.push(character);
      return character;
    };

    const grid = () => cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const cellOf = (character: GameCharacter): number => pieceCellOf(grid(), character, table.gridSize);
    const askedCell = () => cellIndexAt(grid(), position.x, position.y);

    it('stands the party around the spot it was asked for', () => {
      const party = makeParty('パーティA');
      const members = [makeMember(party, '花子'), makeMember(party, '太郎'), makeMember(party, '次郎')];

      const placed = service.gatherParty(position, party);

      expect(placed).toBe(3);
      const cells = members.map(cellOf);
      expect(cells).toContain(askedCell());
      expect(new Set(cells).size).toBe(3);
      expect(cells).not.toContain(pieceCellOf(grid(), members[0], table.gridSize, { x: 0, y: 0 }));
    });

    it('gathers a party on the floor of the storey seen at the spot, and nowhere off it', () => {
      const floor = layUpperFloor(table, { col: 4, row: 4, width: 2, height: 1 });
      const party = makeParty('パーティA');
      const members = [makeMember(party, '花子'), makeMember(party, '太郎'), makeMember(party, '次郎')];

      expect(service.gatherParty(position, party)).toBe(2);
      expect(members.map(({ posZ }) => posZ).sort((a, b) => a - b)).toEqual([0, 100, 100]);
      floor.destroy();
    });

    it('brings a member’s parts along to where it now stands', () => {
      const party = makeParty('パーティA');
      const dragon = makeMember(party, '竜');
      const head = makeMember(null, '頭');
      head.ridingOn = dragon.identifier;
      head.rideSeat = 'part';

      service.gatherParty(position, party);

      expect(cellOf(dragon)).toBe(askedCell());
      expect([head.location.x, head.location.y]).toEqual([dragon.location.x, dragon.location.y]);
    });

    it('leaves a member that is not on the table where it is', () => {
      const party = makeParty('パーティA');
      const here = makeMember(party, '花子');
      const away = makeMember(party, '次郎', false);

      const placed = service.gatherParty(position, party);

      expect(placed).toBe(1);
      expect(away.isVisibleOnTable).toBe(false);
      expect(away.location.x).toBe(0);
      expect(cellOf(here)).toBe(askedCell());
    });

    it('brings the rest onto the table when that is what was picked', () => {
      const party = makeParty('パーティA');
      const here = makeMember(party, '花子');
      const away = makeMember(party, '次郎', false);

      const placed = service.gatherParty(position, party, true);

      expect(placed).toBe(2);
      expect(away.isVisibleOnTable).toBe(true);
      expect([cellOf(here), cellOf(away)]).toContain(askedCell());
      expect(cellOf(away)).not.toBe(cellOf(here));
    });

    it('leaves a member the master put out of sight where the master left it, even where the rest are brought in', () => {
      const party = makeParty('パーティA');
      const here = makeMember(party, '花子');
      const away = makeMember(party, '次郎', false);
      const hidden = makeMember(party, '伏兵');
      hidden.setLocation(CONCEALED_LOCATION);
      hidden.location.x = 0;
      hidden.location.y = 0;

      const placed = service.gatherParty(position, party, true);

      expect(placed).toBe(2);
      expect(hidden.location).toEqual({ name: CONCEALED_LOCATION, x: 0, y: 0 });
      expect([cellOf(here), cellOf(away)]).toContain(askedCell());
    });

    it('leaves a member brought in with no room to stand in off the table', () => {
      table.width = 1;
      table.height = 1;
      const party = makeParty('パーティA');
      makeMember(party, '花子');
      const away = makeMember(party, '次郎', false);

      const placed = service.gatherParty({ x: 25, y: 25, z: 0 }, party, true);

      expect(placed).toBe(1);
      expect(away.isVisibleOnTable).toBe(false);
    });

    it('tells the room and this screen about every piece it moved', () => {
      // A piece moved only in this browser is the worst of the failures this can have: the
      // master sees the party gathered and nobody else does. Both readings are taken from
      // state rather than from what was called, so the check holds however it is carried out.
      const party = makeParty('パーティA');
      const members = [makeMember(party, '花子'), makeMember(party, '太郎')];
      const objectChange = TestBed.inject(ObjectChangeService);
      const announced = members.map((member) => member.majorVersion);
      const seen = members.map((member) => objectChange.versionOf(member.identifier)());

      service.gatherParty(position, party);

      members.forEach((member, index) => {
        expect(member.majorVersion).toBeGreaterThan(announced[index]);
        expect(objectChange.versionOf(member.identifier)()).toBeGreaterThan(seen[index]);
      });
    });

    it('leaves alone a piece that belongs to no party', () => {
      const party = makeParty('パーティA');
      makeMember(party, '花子');
      const outsider = makeMember(null, '通行人');
      outsider.location.x = 225;
      outsider.location.y = 225;
      const stood = cellOf(outsider);

      service.gatherParty(position, party);

      expect(cellOf(outsider)).toBe(stood);
    });

    it('brings the mount a member rides along with it, the member on it, rather than leaving it ridden far off', () => {
      const party = makeParty('パーティA');
      const knight = makeMember(party, '騎士');
      const horse = makeMember(null, '馬');
      horse.size = 2;
      horse.mountable = '1';
      horse.location.x = horse.location.y = 400;
      knight.location.x = knight.location.y = 425;
      knight.ridingOn = horse.identifier;

      const placed = service.gatherParty(position, party);

      expect(placed).toBe(1);
      expect(knight.ridingOn).toBe(horse.identifier);
      expect([knight.location.x, knight.location.y]).toEqual([horse.location.x + 25, horse.location.y + 25]);
      expect(horse.location.x).toBeLessThan(400);
    });

    it('brings the body a member is a part of along with it', () => {
      const party = makeParty('パーティA');
      const arm = makeMember(party, '腕');
      const dragon = makeMember(null, '竜');
      dragon.size = 3;
      dragon.location.x = dragon.location.y = 400;
      arm.ridingOn = dragon.identifier;
      arm.rideSeat = 'part';

      service.gatherParty(position, party);

      expect(dragon.location.x).toBeLessThan(400);
      expect([arm.location.x, arm.location.y]).toEqual([dragon.location.x + 50, dragon.location.y + 50]);
    });

    it('lets go of a member, or the mount it rides, held by a piece left where it stands', () => {
      const party = makeParty('パーティA');
      const hero = makeMember(party, '勇者');
      const ogre = makeMember(null, 'オーガ');
      ogre.location.x = ogre.location.y = 450;
      hero.grabbedBy = ogre.identifier;
      const knight = makeMember(party, '騎士');
      const horse = makeMember(null, '馬');
      horse.mountable = '1';
      knight.ridingOn = horse.identifier;
      horse.grabbedBy = ogre.identifier;

      service.gatherParty(position, party);

      expect(hero.grabbedBy).toBe('');
      expect(horse.grabbedBy).toBe('');
      expect([ogre.location.x, ogre.location.y]).toEqual([450, 450]);
      expect([knight.location.x, knight.location.y]).toEqual([horse.location.x, horse.location.y]);
    });

    it('does not stand the party on ground somebody else holds', () => {
      const party = makeParty('パーティA');
      const member = makeMember(party, '花子');
      const outsider = makeMember(null, '通行人');
      outsider.location.x = 200;
      outsider.location.y = 200;

      service.gatherParty(position, party);

      expect(cellOf(member)).not.toBe(cellOf(outsider));
    });
  });

  describe('createDeckFromTag()', () => {
    const position = { x: 100, y: 120, z: 0 };
    const created: { destroy(): void }[] = [];

    function taggedImage(url: string, name: string, tag: string): string {
      const image = ImageStorage.instance.add(url);
      image.context.name = name;
      const imageTag = ImageTag.create(image.identifier);
      imageTag.tag = tag;
      created.push(imageTag);
      return image.identifier;
    }

    afterEach(() => {
      for (const object of created.splice(0)) object.destroy();
      for (const stack of ObjectStore.instance.getObjects<CardStack>(CardStack)) stack.destroy();
      for (const image of ImageStorage.instance.images) ImageStorage.instance.delete(image.identifier);
    });

    it('builds a deck with one card per tagged image', () => {
      taggedImage('test://deck/dragon.png', 'ドラゴン.png', 'デッキA');
      taggedImage('test://deck/mage.png', '魔道士.png', 'デッキA');
      taggedImage('test://deck/other.png', 'よそのカード.png', 'デッキB');

      const stack = service.createDeckFromTag(position, 'デッキA', true);

      expect(stack).not.toBeNull();
      expect(stack!.cards).toHaveLength(2);
      expect(stack!.cards.map((card) => card.name).sort()).toEqual(['ドラゴン', '魔道士']);
      expect(stack!.name).toBe('デッキA');
    });

    it('deals no card of a tag someone else keeps to themselves', () => {
      taggedImage('test://deck/boss.png', 'ボス.png', '秘密のデッキ');
      ImageTagLock.lock('秘密のデッキ', 'owner_someone-else');
      created.push(ImageTagLock.get('秘密のデッキ')!);
      PeerCursor.createMyCursor().role = PeerRole.Player;

      expect(service.createDeckFromTag(position, '秘密のデッキ', true)).toBeNull();
      PeerCursor.myCursor = null!;
    });

    it('names the cards by default when the image names are not wanted', () => {
      taggedImage('test://deck/knight.png', '騎士.png', 'デッキC');

      const stack = service.createDeckFromTag(position, 'デッキC', false);

      expect(stack!.cards[0].name).not.toBe('騎士');
    });

    it('builds no deck when no image matches', () => {
      expect(service.createDeckFromTag(position, '空のタグ', true)).toBeNull();
    });
  });
});
