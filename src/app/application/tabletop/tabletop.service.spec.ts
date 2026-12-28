import { computed } from '@angular/core';
import { inject, TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SeatViewPreferenceService } from '@axe/application/ui/seat-view-preference.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitXmlLoaded } from '@axe/core/event/domain-events';
import { childrenChanged$, membershipChanged$, objectChanged$ } from '@axe/core/sync/object-event-extension';
import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { ModelTag } from '@axe/domain/media/model-tag';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import {
  defaultSwitchDefinition,
  encodeSwitchDefinition,
  newSwitchAction,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { forgettingFine } from '@axe/domain/tabletop/seat-view';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { locationOnBench } from '@axe/domain/tabletop/table-surface';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { lookBy, setSeatDisplay } from '@axe/testing/seat-view';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

describe('TabletopService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, TabletopService],
    });
  });

  it('should be created', inject([TabletopService], (service: TabletopService) => {
    expect(service).toBeTruthy();
  }));

  describe('what lies out on the table', () => {
    afterEach(() => {
      for (const note of ObjectStore.instance.getObjects(TextNote)) note.destroy();
      for (const die of ObjectStore.instance.getObjects(DiceSymbol)) die.destroy();
    });

    it.each([CONCEALED_LOCATION, 'graveyard'])('leaves out a note and a die moved to %s', async (away) => {
      const service = TestBed.inject(TabletopService);
      const note = TextNote.create('note', 'words', 5, 4, 3);
      const die = DiceSymbol.create('die', DiceType.D6, 1);
      note.setLocation('table');
      die.setLocation('table');
      await waitFor(() => service.textNotes.includes(note) && service.diceSymbols.includes(die), {
        description: 'the note and the die to reach the table',
      });

      note.setLocation(away);
      die.setLocation(away);
      await waitFor(() => !service.textNotes.includes(note) && !service.diceSymbols.includes(die), {
        description: 'the note and the die to leave the table',
      });

      note.setLocation('table');
      die.setLocation('table');
      await waitFor(() => service.textNotes.includes(note) && service.diceSymbols.includes(die), {
        description: 'the note and the die to come back',
      });
    });
  });

  describe('a range fixed to a piece', () => {
    afterEach(() => {
      for (const range of ObjectStore.instance.getObjects(RangeArea)) range.destroy();
      for (const character of ObjectStore.instance.getObjects(GameCharacter)) character.destroy();
    });

    it.each([CONCEALED_LOCATION, 'graveyard'])('is off the table while its piece is in %s', async (away) => {
      const service = TestBed.inject(TabletopService);
      const carrier = new GameCharacter();
      carrier.initialize();
      carrier.setLocation('table');
      const range = RangeArea.create('range', 1, 1, 100);
      range.setLocation('table');
      range.followingCharacterIdentifier = carrier.identifier;
      await waitFor(() => service.ranges.includes(range), { description: 'the range to reach the table' });

      carrier.setLocation(away);
      await waitFor(() => !service.ranges.includes(range), { description: 'the range to leave with its piece' });

      carrier.setLocation('table');
      await waitFor(() => service.ranges.includes(range), { description: 'the range to come back with its piece' });
    });
  });

  describe('a switch brought in from a file', () => {
    afterEach(() => {
      for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
      PeerCursor.myCursor = null!;
    });

    it('names what it brings back by the identifier that has in this room, not the one it was saved with', () => {
      TestBed.inject(TabletopService);
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      const ambush = GameCharacter.create('ゴブリン', 1, '');
      ambush.setLocation(CONCEALED_LOCATION);
      const block = xml2element('<terrain><board-switch></board-switch></terrain>')!;
      const reveal = { ...newSwitchAction('reveal'), target: { identifier: 'saved-goblin', name: 'ゴブリン' } };
      block.firstElementChild!.setAttribute(
        'definition',
        encodeSwitchDefinition({ ...defaultSwitchDefinition(), actions: [reveal] })
      );

      emitXmlLoaded({ xmlElement: block });

      const [brought] = ObjectStore.instance.getObjects<BoardSwitch>(BoardSwitch);
      expect(brought.def.actions).toMatchObject([{ kind: 'reveal', target: { identifier: ambush.identifier } }]);
    });
  });

  describe('a character brought in from a file', () => {
    afterEach(() => {
      for (const character of ObjectStore.instance.getObjects(GameCharacter)) character.destroy();
      for (const party of ObjectStore.instance.getObjects(Party)) party.destroy();
      PeerCursor.myCursor = null!;
    });

    it('belongs to the one who brought it in, not to whoever saved it', () => {
      TestBed.inject(TabletopService);
      PeerCursor.createMyCursor().userId = 'the-dropper';

      emitXmlLoaded({ xmlElement: xml2element('<character owner="whoever-saved-it"></character>')! });

      const [character] = ObjectStore.instance.getObjects(GameCharacter);
      expect(character.owner).toBe('the-dropper');
    });

    describe('with the parts it was saved with', () => {
      /** A body and its parts, where they stood told by their height alone, as happy-dom takes no attribute with a dot in its name. */
      const body = '<character posZ="5"></character>';
      const parts = () =>
        xml2element(
          '<piece-parts>' +
            '<character posZ="15" ridingOn="old-body" rideSeat="part" owner="whoever-saved-it"></character>' +
            '<character posZ="5" ridingOn="old-body" rideSeat="part"></character>' +
            '<chat-tab name="no part"></chat-tab>' +
            '</piece-parts>'
        )!;

      it('puts them down as its parts, standing where they stood against it, wherever it is brought to', () => {
        TestBed.inject(TabletopService);
        PeerCursor.createMyCursor().userId = 'the-dropper';

        emitXmlLoaded({ xmlElement: xml2element(body)!, along: parts() });

        const brought = ObjectStore.instance.getObjects(GameCharacter).find((piece) => !piece.isWrittenAsPart)!;
        const along = brought.partsAlong();
        expect(
          along.map((part) => [
            part.location.x - brought.location.x,
            part.location.y - brought.location.y,
            part.posZ - brought.posZ,
            part.owner,
          ])
        ).toEqual([
          [0, 0, 10, 'the-dropper'],
          [0, 0, 0, 'the-dropper'],
        ]);
        expect(ObjectStore.instance.getObjects(GameCharacter)).toHaveLength(3);
        expect(ObjectStore.instance.getObjects(ChatTab).some((tab) => tab.name === 'no part')).toBe(false);
      });

      it('reads nothing among them that is no piece, which reading would make in the room', () => {
        TestBed.inject(TabletopService);
        const along = xml2element(
          '<piece-parts><model-tag modelIdentifier="statue" tag="棚"></model-tag></piece-parts>'
        )!;

        emitXmlLoaded({ xmlElement: xml2element(body)!, along });

        expect(ModelTag.get('statue')).toBeNull();
      });

      it('gives each piece brought in from the same file parts of its own', () => {
        TestBed.inject(TabletopService);

        emitXmlLoaded({ xmlElement: xml2element(body)!, along: parts() });
        emitXmlLoaded({ xmlElement: xml2element(body)!, along: parts() });

        const bodies = ObjectStore.instance.getObjects(GameCharacter).filter((piece) => !piece.isWrittenAsPart);
        expect(bodies).toHaveLength(2);
        expect(bodies.map((piece) => piece.partsAlong().length)).toEqual([2, 2]);
      });
    });

    it('joins no party, even one in this room under the name it was saved with', () => {
      TestBed.inject(TabletopService);
      new Party('party-1').initialize();

      emitXmlLoaded({ xmlElement: xml2element('<character partyIdentifier="party-1"></character>')! });

      const [character] = ObjectStore.instance.getObjects(GameCharacter);
      expect(character.partyIdentifier).toBe('');
    });
  });

  describe('a chat tab brought in from a file', () => {
    afterEach(() => {
      for (const tab of ObjectStore.instance.getObjects(ChatTab)) tab.destroy();
      ObjectStore.instance.clearDeleteHistory();
      vi.restoreAllMocks();
    });

    const saved = '<chat-tab identifier="tab-saved" name="冒険"><chat identifier="line-saved">x</chat></chat-tab>';

    it('comes in as a copy under names of its own beside a tab here under the names it was saved with', () => {
      TestBed.inject(TabletopService);
      const here = ChatTabList.instance.addChatTab('冒険', 'tab-saved');

      emitXmlLoaded({ xmlElement: xml2element(saved)! });

      const tabs = ObjectStore.instance.getObjects(ChatTab).filter((tab) => tab.name === '冒険');
      expect(tabs).toHaveLength(2);
      expect(tabs.find((tab) => tab !== here)?.identifier).not.toBe('tab-saved');
      expect(ObjectStore.instance.get('tab-saved')).toBe(here);
    });

    it('points the copy’s replies and quotations at its own lines, not at the tab it stands beside', () => {
      TestBed.inject(TabletopService);
      ChatTabList.instance.addChatTab('冒険', 'tab-saved');

      emitXmlLoaded({
        xmlElement: xml2element(
          '<chat-tab identifier="tab-saved" name="冒険"><chat identifier="line-1">x</chat>' +
            '<chat identifier="line-2" replyTo="line-1" quoteOf="line-1">y</chat></chat-tab>'
        )!,
      });

      const copy = ObjectStore.instance.getObjects(ChatTab).find((tab) => tab.identifier !== 'tab-saved')!;
      const first = copy.chatMessages.find((line) => line.text === 'x')!;
      const second = copy.chatMessages.find((line) => line.text === 'y')!;
      expect(first.identifier).not.toBe('line-1');
      expect(second.replyTo).toBe(first.identifier);
      expect(second.quoteOf).toBe(first.identifier);
    });

    it('says the tab and its lines are coming back under their names when none is here', () => {
      TestBed.inject(TabletopService);
      const announce = vi.spyOn(ObjectStore.instance, 'announceComingBack');

      emitXmlLoaded({ xmlElement: xml2element(saved)! });

      expect(announce).toHaveBeenCalledWith(['tab-saved', 'line-saved']);
      expect(ObjectStore.instance.get('tab-saved')).toBeInstanceOf(ChatTab);
    });
  });

  describe('lightSources', () => {
    it('brings the lights of the table being looked at, and leaves the other table its own', async () => {
      const service = TestBed.inject(TabletopService);
      const here = new GameTable();
      here.initialize();
      const there = new GameTable();
      there.initialize();
      const lamp = LightSource.create('lamp');
      lamp.location = { name: 'table', x: 0, y: 0 };
      there.appendChild(lamp);
      TableSelecter.instance.viewTableIdentifier = here.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.lightSources).toEqual([]);

      TableSelecter.instance.viewTableIdentifier = there.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.lightSources.map((light) => light.identifier)).toEqual([lamp.identifier]);

      here.destroy();
      there.destroy();
    });
  });

  describe('the boards of another table', () => {
    let here: GameTable;
    let there: GameTable;
    let bench: WhiteBoard;
    let waiting: GameCharacter;

    beforeEach(async () => {
      here = new GameTable();
      here.initialize();
      there = new GameTable();
      there.initialize();
      bench = WhiteBoard.create('控え', 4, 1, 1);
      bench.place = 'bench';
      bench.location = { name: 'table', x: 0, y: 0 };
      there.appendChild(bench);
      waiting = GameCharacter.create('待つ人', 1, '');
      waiting.location = locationOnBench({ name: 'table', x: 0, y: 0 }, bench.identifier);
      TableSelecter.instance.viewTableIdentifier = here.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    afterEach(() => {
      for (const object of [waiting, bench, here, there]) object.destroy();
    });

    it('brings a bench set on every table, and whoever waits on it, to the table in view, and takes them away again', async () => {
      const service = TestBed.inject(TabletopService);
      expect(service.whiteBoards).toEqual([]);
      expect(service.characters).not.toContain(waiting);

      bench.standsOnEveryTable = true;
      await waitFor(() => service.whiteBoards.includes(bench) && service.characters.includes(waiting), {
        description: 'the bench and the piece waiting on it to stand on the table in view',
      });

      bench.standsOnEveryTable = false;
      await waitFor(() => !service.whiteBoards.includes(bench) && !service.characters.includes(waiting), {
        description: 'the bench and the piece waiting on it to leave the table in view',
      });
    });
  });

  describe('a table coming or going while the selecter stays as it was', () => {
    let tables: GameTable[];

    /** What finds the table in view as about twenty readers do: by the selecter's version alone. */
    function followingTheSelecter() {
      const objectChange = TestBed.inject(ObjectChangeService);
      return TestBed.runInInjectionContext(() =>
        computed(() => {
          objectChange.versionOf(TableSelecter.instance.identifier)();
          return TableSelecter.instance.viewTable?.identifier;
        })
      );
    }

    beforeEach(() => {
      const first = new GameTable();
      first.initialize();
      tables = [first];
    });

    afterEach(() => {
      for (const table of tables) if (ObjectStore.instance.get(table.identifier)) table.destroy();
    });

    it('turns to the chosen table as it comes after the selecter that chose it, as a room is joined', () => {
      const service = TestBed.inject(TabletopService);
      const following = followingTheSelecter();
      TableSelecter.instance.viewTableIdentifier = 'table-chosen-later';
      expect(service.tableInView()).not.toBe('table-chosen-later');
      expect(following()).not.toBe('table-chosen-later');

      const chosen = new GameTable('table-chosen-later');
      chosen.gridSize = 61;
      tables.push(chosen);
      ObjectStore.instance.add(chosen, false);

      expect(service.tableInView()).toBe('table-chosen-later');
      expect(service.gridSize()).toBe(61);
      expect(following()).toBe('table-chosen-later');
    });

    it('turns from the table in view as it is taken out quietly, and leaves what stood on it behind', () => {
      const service = TestBed.inject(TabletopService);
      const viewed = new GameTable();
      viewed.initialize();
      tables.push(viewed);
      const board = WhiteBoard.create('板', 4, 1, 1);
      board.location = { name: 'table', x: 0, y: 0 };
      viewed.appendChild(board);
      TableSelecter.instance.viewTableIdentifier = viewed.identifier;
      const following = followingTheSelecter();
      expect(following()).toBe(viewed.identifier);
      expect(service.whiteBoards).toContain(board);

      ObjectStore.instance.remove(viewed);

      expect(following()).not.toBe(viewed.identifier);
      expect(service.whiteBoards).not.toContain(board);
      board.destroy();
    });
  });

  describe('the pictures laid on the floor', () => {
    it('brings those of the table being looked at, and leaves the other table its own', async () => {
      const service = TestBed.inject(TabletopService);
      const here = new GameTable();
      here.initialize();
      const there = new GameTable();
      there.initialize();
      const picture = FloorPicture.create('地図', 'map', 4, 3);
      there.appendChild(picture);
      TableSelecter.instance.viewTableIdentifier = here.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.floorPictures).toEqual([]);

      TableSelecter.instance.viewTableIdentifier = there.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.floorPictures.map((laid) => laid.identifier)).toEqual([picture.identifier]);

      here.destroy();
      there.destroy();
    });

    it('lays one brought in from a file on the table in view, not held where it was saved held', async () => {
      TestBed.inject(TabletopService);
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));

      emitXmlLoaded({ xmlElement: xml2element('<floor-picture isLock="true" rotate="15"></floor-picture>')! });

      expect(table.floorPictures.map((laid) => [laid.isLock, laid.rotate])).toEqual([[false, 15]]);
      table.destroy();
    });

    it('lays none brought in from a file on a table that holds as many as it may, and says why', async () => {
      TestBed.inject(TabletopService);
      const table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      while (table.floorPictures.length < MAX_FLOOR_PICTURES)
        table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      const before = ObjectStore.instance.getObjects(FloorPicture).length;

      emitXmlLoaded({ xmlElement: xml2element('<floor-picture rotate="15"></floor-picture>')! });

      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
      expect(ObjectStore.instance.getObjects(FloorPicture)).toHaveLength(before);
      expect(TestBed.inject(SnackbarService).current()?.message).toContain(String(MAX_FLOOR_PICTURES));
      table.destroy();
    });
  });

  describe("changing the size of a table's cells", () => {
    let here: GameTable;
    let there: GameTable;
    let goblin: GameCharacter;
    let wall: Terrain;

    beforeEach(async () => {
      here = new GameTable();
      here.gridSize = 50;
      here.initialize();
      there = new GameTable();
      there.gridSize = 50;
      there.initialize();
      wall = Terrain.create('壁', 1, 1, 1, '', '');
      wall.location = { ...wall.location, x: 50, y: 100 };
      there.appendChild(wall);
      goblin = GameCharacter.create('ゴブリン', 1, '');
      goblin.location = { ...goblin.location, name: 'table', x: 100, y: 150 };
      TableSelecter.instance.viewTableIdentifier = here.identifier;
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    afterEach(() => {
      for (const object of [goblin, wall, here, there]) object.destroy();
    });

    it('moves the pieces out on the table in view along with it', () => {
      TestBed.inject(TabletopService).changeCellSize(here, 100);

      expect(here.gridSize).toBe(100);
      expect([goblin.location.x, goblin.location.y]).toEqual([200, 300]);
    });

    it('moves the pieces the master put out of sight from the table in view, to come back to their cells', () => {
      const concealment = TestBed.inject(ConcealmentService);
      const note = TextNote.create('メモ', 'メモ');
      note.location = { ...note.location, name: 'table', x: 0, y: 50 };
      const stack = CardStack.create('山札');
      stack.location = { ...stack.location, name: 'table', x: 150, y: 50 };
      expect([concealment.conceal(goblin), concealment.conceal(note), concealment.conceal(stack)]).toEqual([
        true,
        true,
        true,
      ]);

      try {
        TestBed.inject(TabletopService).changeCellSize(here, 100);

        expect([goblin.location.x, goblin.location.y]).toEqual([200, 300]);
        expect([note.location.x, note.location.y]).toEqual([0, 100]);
        expect([stack.location.x, stack.location.y]).toEqual([300, 100]);
        concealment.reveal(goblin);
        expect([goblin.location.name, goblin.location.x]).toEqual(['table', 200]);
      } finally {
        for (const object of [stack, note]) object.destroy();
      }
    });

    it('moves only the pieces of a table that is not in view', () => {
      TestBed.inject(TabletopService).changeCellSize(there, 25);

      expect(there.gridSize).toBe(25);
      expect([wall.location.x, wall.location.y]).toEqual([25, 50]);
      expect([goblin.location.x, goblin.location.y]).toEqual([100, 150]);
    });

    it('keeps the size within the bounds a cell may take', () => {
      TestBed.inject(TabletopService).changeCellSize(here, 9999);

      expect(here.gridSize).toBe(256);
    });
  });

  describe('the table in view', () => {
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
    });

    afterEach(() => {
      ObjectStore.instance.remove(table);
    });

    /**
     * It hands back the same table every time, so under the default equality a new version never reaches anything downstream.
     * It shows up as an edit that never appears on screen.
     */
    it('carries a change to the table through to everything derived from it', async () => {
      const service = TestBed.inject(TabletopService);
      expect(service.gridSize()).toBe(table.gridSize);
      expect(service.mode2d()).toBe(false);
      expect(service.orthographicProjection()).toBe(false);

      table.gridSize = 77;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.gridSize()).toBe(77);
    });

    it('tells what reads the table’s own fields of a field written, and what finds what is under it also of that coming or going', () => {
      const service = TestBed.inject(TabletopService);
      let fieldsRead = 0;
      let membersRead = 0;
      const fields = TestBed.runInInjectionContext(() => computed(() => (service.currentTableFields(), ++fieldsRead)));
      const members = TestBed.runInInjectionContext(() =>
        computed(() => (service.currentTableMembers(), ++membersRead))
      );
      const both = () => [fields(), members()];
      both();

      childrenChanged$.emit({ identifier: table.identifier });
      expect(both()).toEqual([1, 1]);

      membershipChanged$.emit({ identifier: table.identifier });
      expect(both()).toEqual([1, 2]);

      objectChanged$.emit({ identifier: table.identifier, aliasName: GameTable.aliasName, isSendFromSelf: true });
      expect(both()).toEqual([2, 3]);
    });

    it('lies flat where this reader asked for that, whatever the table recommends', () => {
      const service = TestBed.inject(TabletopService);
      expect(service.mode2d()).toBe(false);

      lookBy('flat');

      expect(service.mode2d()).toBe(true);
    });

    it.each([
      ['auto', false, false],
      ['auto', true, true],
      ['perspective', false, false],
      ['perspective', true, false],
      ['flat', false, true],
      ['flat', true, true],
      ['isometric', false, false],
      ['isometric', true, false],
      ['tabletop', false, true],
      ['tabletop', true, true],
    ] as const)(
      'gives a seat asking for %s over a table recommending flat %s an effective 2D of %s',
      async (seat, recommendsFlat, effective) => {
        const service = TestBed.inject(TabletopService);
        table.mode2d = recommendsFlat;
        lookBy(seat);
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(service.viewRecommendation().view).toBe(recommendsFlat ? 'flat' : 'perspective');
        expect(service.seenView().follows).toBe(seat === 'auto');
        expect(service.mode2d()).toBe(effective);
      }
    );

    it('drops the perspective the table asks to be drawn without, but only while it is seen flat', async () => {
      const service = TestBed.inject(TabletopService);
      table.orthographicProjection = true;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.orthographicProjection()).toBe(false);

      table.mode2d = true;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.orthographicProjection()).toBe(true);
    });

    it('drops the perspective for a seat looking isometrically, whatever the table asks', async () => {
      const service = TestBed.inject(TabletopService);
      lookBy('isometric');

      expect(service.isometric()).toBe(true);
      expect(service.orthographicProjection()).toBe(true);
    });

    it('answers with what this screen was told, and with the table for the rest', async () => {
      const service = TestBed.inject(TabletopService);
      table.multiAngleEnabled = true;
      table.multiAngleTickerEnabled = true;
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(service.display().multiAngleEnabled).toBe(true);

      setSeatDisplay({ multiAngleEnabled: false });

      expect(service.display().multiAngleEnabled).toBe(false);
      expect(service.display().multiAngleTickerEnabled).toBe(true);

      TestBed.inject(SeatViewPreferenceService).update((choice) => forgettingFine(choice, 'perspective'));

      expect(service.display().multiAngleEnabled).toBe(true);
    });
  });
});
