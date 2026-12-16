import { TestBed } from '@angular/core/testing';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { FunctionalPaintService } from '@axe/application/tabletop/functional-paint.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import {
  defaultSwitchDefinition,
  encodeSwitchDefinition,
  SwitchDefinition,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { TableRay } from '@axe/domain/tabletop/camera/table-camera';
import { DEFAULT_FUNCTION_SPEC, FunctionPaintPlan, sanitizeFunctionSpec } from '@axe/domain/tabletop/function-paint';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger, triggersOn } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { FirstPersonSwitchService } from '@axe/features/first-person/first-person-switch.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { vi } from 'vitest';

const GRID = 50;
const EYE_Z = 40;

describe('FirstPersonSwitchService', () => {
  let table: GameTable;
  let said: string[];

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.firstPersonPiece);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    PeerCursor.myCursor.userId = 'me';
    said = [];
    const macro = TestBed.inject(CharacterMacroService);
    vi.spyOn(macro, 'currentTab').mockReturnValue({ plCanSpeak: true } as unknown as ChatTab);
    vi.spyOn(macro, 'sendAsCharacter').mockImplementation(async (character, line) => {
      said.push(`${character.name}:${line}`);
      return null;
    });
    vi.spyOn(macro, 'sendAsSelf').mockImplementation(async (line) => {
      said.push(`self:${line}`);
      return null;
    });
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.firstPersonPiece);
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  function service(): FirstPersonSwitchService {
    return TestBed.inject(FirstPersonSwitchService);
  }

  function touch(identifier: string): void {
    TestBed.inject(ObjectChangeService).notifyChanged(identifier);
  }

  /** A piece this seat looks out of, at a cell and facing a way (90 is east). */
  function lookOutOf(col: number, row: number, rotate: number): GameCharacter {
    const piece = GameCharacter.create('歩き手', 1, '');
    piece.location = { name: 'table', x: col * GRID, y: row * GRID };
    piece.rotate = rotate;
    TestBed.inject(FirstPersonService).enterSeat(piece.identifier);
    return piece;
  }

  function definition(line: string, change: Partial<SwitchDefinition> = {}): SwitchDefinition {
    return { ...defaultSwitchDefinition(), actions: [{ kind: 'say', text: line, delayMs: 0, extra: {} }], ...change };
  }

  /** A chest a cell across and a cell high on a cell of the table, locked in place unless asked, with a switch. */
  function chestAt(col: number, row: number, line: string, locked = true): BoardSwitch {
    const chest = Terrain.create('宝箱', 1, 1, 1, 'stone', 'slab');
    chest.location = { name: 'table', x: col * GRID, y: row * GRID };
    chest.isLocked = locked;
    table.appendChild(chest);
    const made = new BoardSwitch();
    made.initialize();
    made.write(definition(line));
    chest.appendChild(made);
    return made;
  }

  /** A switch on one face of what it hangs under, saying a line. */
  function onFace(host: Terrain | GameCharacter, face: string, line: string): BoardSwitch {
    const made = new BoardSwitch();
    made.initialize();
    made.face = face;
    made.write(definition(line));
    host.appendChild(made);
    return made;
  }

  /** Ground pressed rather than walked on, painted over cells of the table for the room to see. */
  function groundAt(col: number, row: number, width: number, line: string): TableTrigger {
    const trigger = sanitizeFunctionSpec({
      ...DEFAULT_FUNCTION_SPEC,
      trigger: {
        ...DEFAULT_FUNCTION_SPEC.trigger,
        moment: 'press',
        press: encodeSwitchDefinition(definition(line)),
        shownTo: 'room',
      },
    }).trigger;
    const plan: FunctionPaintPlan = {
      blocked: [],
      terrain: { add: [], remove: [] },
      mask: { add: [], remove: [] },
      moveCost: { add: [], remove: [] },
      ambience: { add: [], remove: [] },
      trigger: { add: [{ col, row, width, height: 1, spec: trigger }], remove: [] },
    };
    TestBed.inject(FunctionalPaintService).apply(plan);
    return triggersOn(table).at(-1)!;
  }

  /** The line of sight from the eye of a piece standing at a cell, running the way given. */
  function sightFrom(col: number, row: number, x: number, y: number, z: number): TableRay {
    const length = Math.hypot(x, y, z);
    return {
      origin: { x: (col + 0.5) * GRID, y: (row + 0.5) * GRID, z: EYE_Z },
      direction: { x: x / length, y: y / length, z: z / length },
      from: 0,
    };
  }

  describe('the switch the hand reaches', () => {
    it('is that of a locked block just ahead, pressed as the piece looked out of', async () => {
      const chest = chestAt(6, 5, 'opened');
      lookOutOf(5, 5, 90);

      expect(service().ahead()).toBe(chest);
      expect((await service().pressAhead())?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:opened']);
    });

    it('passes over a block not locked, a switch put away, and a block this seat is not shown', () => {
      const chest = chestAt(6, 5, 'opened', false);
      lookOutOf(5, 5, 90);
      expect(service().ahead()).toBeNull();

      const block = chest.parent as Terrain;
      block.isLocked = true;
      chest.retired = true;
      touch(block.identifier);
      touch(chest.identifier);
      expect(service().ahead()).toBeNull();

      chest.retired = false;
      touch(chest.identifier);
      expect(service().ahead()).toBe(chest);

      vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(false);
      touch(block.identifier);
      expect(service().ahead()).toBeNull();
    });

    it('is that of the ground painted ahead, else underfoot, and a block ahead comes before ground there', async () => {
      const ground = groundAt(4, 5, 2, 'clicked');
      const piece = lookOutOf(5, 5, 270);
      expect(service().ahead()).toBe(ground.pressSwitch);

      piece.rotate = 90;
      touch(piece.identifier);
      expect(service().ahead()).toBe(ground.pressSwitch);
      expect((await service().pressAhead())?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:clicked']);

      const chest = chestAt(6, 5, 'opened');
      expect(service().ahead()).toBe(chest);
    });

    it('follows the piece as it turns to a switch and away from it', () => {
      const chest = chestAt(6, 5, 'opened');
      const piece = lookOutOf(5, 5, 0);
      expect(service().ahead()).toBeNull();

      piece.rotate = 90;
      touch(piece.identifier);
      expect(service().ahead()).toBe(chest);

      piece.rotate = 180;
      touch(piece.identifier);
      expect(service().ahead()).toBeNull();
    });

    it('is none for a seat that does not walk the piece looked out of, which presses nothing', async () => {
      chestAt(6, 5, 'opened');
      const piece = lookOutOf(5, 5, 90);
      piece.isLock = true;
      touch(piece.identifier);

      expect(service().ahead()).toBeNull();
      expect(await service().pressAhead()).toBeNull();
      expect(said).toEqual([]);
    });

    it('is held to the switch’s reach from the piece looked out of, not from the piece the chat speaks as', async () => {
      const chest = chestAt(6, 5, 'opened');
      chest.write(definition('opened', { range: 1 }));
      const elsewhere = GameCharacter.create('遠くの人', 1, '');
      elsewhere.location = { name: 'table', x: 0, y: 0 };
      TestBed.inject(ChatSpeakerService).set(elsewhere.identifier);
      lookOutOf(5, 5, 90);

      expect((await service().pressAhead())?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:opened']);
    });
    it('is that on the side of the block turned towards the piece, else that on the whole block', async () => {
      const chest = chestAt(6, 5, 'whole');
      const block = chest.parent as Terrain;
      const west = onFace(block, 'w', 'west side');
      onFace(block, 'e', 'east side');
      const piece = lookOutOf(5, 5, 90);
      expect(service().ahead()).toBe(west);

      piece.location = { name: 'table', x: 6 * GRID, y: 4 * GRID };
      piece.rotate = 180;
      touch(piece.identifier);
      expect(service().ahead()).toBe(chest);
      expect((await service().pressAhead())?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:whole']);
    });

    it('is that on the top of the block the piece stands on, where nothing ahead has one', () => {
      const floor = Terrain.create('床石', 1, 1, 0.1, 'stone', 'slab');
      floor.location = { name: 'table', x: 5 * GRID, y: 5 * GRID };
      floor.isLocked = true;
      table.appendChild(floor);
      const top = onFace(floor, 'top', 'pressure plate');
      onFace(floor, 'n', 'north side');
      lookOutOf(5, 5, 0);

      expect(service().ahead()).toBe(top);
    });

    it('is that of anything else laid on the table just ahead, after a block there', async () => {
      const villager = GameCharacter.create('村人', 1, '');
      villager.location = { name: 'table', x: 6 * GRID, y: 5 * GRID };
      const greeting = onFace(villager, '', 'hello');
      vi.spyOn(TestBed.inject(TablePiecesService), 'isShown').mockReturnValue(true);
      const piece = lookOutOf(5, 5, 0);
      expect(service().ahead()).toBeNull();

      piece.rotate = 90;
      touch(piece.identifier);
      expect(service().ahead()).toBe(greeting);
      expect((await service().pressAhead())?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:hello']);
    });
  });

  describe('a press on the view', () => {
    it('presses the switch of the locked block the line of sight meets first', async () => {
      chestAt(7, 5, 'opened');
      lookOutOf(5, 5, 90);

      expect((await service().pressAlong(sightFrom(5, 5, 1, 0, 0)))?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:opened']);
    });

    it('presses the switch on the face of the block the line of sight meets', async () => {
      const chest = chestAt(7, 5, 'whole');
      onFace(chest.parent as Terrain, 'w', 'west side');
      lookOutOf(5, 5, 90);

      expect((await service().pressAlong(sightFrom(5, 5, 1, 0, 0)))?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:west side']);
    });

    it('presses the switch on the whole block where the face the line of sight meets has none', async () => {
      const chest = chestAt(7, 5, 'whole');
      onFace(chest.parent as Terrain, 'e', 'east side');
      lookOutOf(5, 5, 90);

      expect((await service().pressAlong(sightFrom(5, 5, 1, 0, 0)))?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:whole']);
    });

    it('presses the ground painted where the line of sight meets the floor, or the top of a locked block', async () => {
      groundAt(7, 5, 1, 'clicked');
      lookOutOf(5, 5, 90);

      expect((await service().pressAlong(sightFrom(5, 5, 85, 0, -EYE_Z)))?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:clicked']);
    });

    it('presses nothing behind a block in the way, nor through a block not locked, nor up into the air', async () => {
      groundAt(8, 5, 1, 'clicked');
      groundAt(5, 6, 1, 'under the chest');
      const wall = Terrain.create('壁', 1, 1, 2, 'stone', 'slab');
      wall.location = { name: 'table', x: 6 * GRID, y: 5 * GRID };
      wall.isLocked = true;
      table.appendChild(wall);
      chestAt(5, 6, 'opened', false);
      lookOutOf(5, 5, 90);

      expect(await service().pressAlong(sightFrom(5, 5, 135, 0, -EYE_Z))).toBeNull();
      expect(await service().pressAlong(sightFrom(5, 5, 0, 1, 0))).toBeNull();
      expect(await service().pressAlong(sightFrom(5, 5, 0, -1, 1))).toBeNull();
      expect(said).toEqual([]);
    });
  });

  describe('what the master put out of sight, drawn faint where it stood', () => {
    beforeEach(() => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
    });

    async function concealed<T extends Terrain>(block: T): Promise<T> {
      TestBed.inject(ConcealmentService).conceal(block);
      await Promise.resolve();
      return block;
    }

    /** A chest not locked in place, with a switch, put out of sight at a cell of the table. */
    async function concealedChestAt(col: number, row: number, line: string): Promise<BoardSwitch> {
      const chest = chestAt(col, row, line, false);
      await concealed(chest.parent as Terrain);
      return chest;
    }

    it('is reached by the master’s hand just ahead, locked in place or not, and pressed', async () => {
      const chest = await concealedChestAt(6, 5, 'opened');
      lookOutOf(5, 5, 90);

      expect(service().ahead()).toBe(chest);
      expect((await service().pressAhead())?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:opened']);
    });

    it('is reached by the hand of no player it is not drawn for', async () => {
      await concealedChestAt(6, 5, 'opened');
      PeerCursor.myCursor.role = PeerRole.Player;
      lookOutOf(5, 5, 90);

      expect(service().ahead()).toBeNull();
    });

    it('is pressed where the line of sight meets it before what lies behind it on the table', async () => {
      groundAt(8, 5, 1, 'clicked');
      await concealedChestAt(7, 5, 'opened');
      lookOutOf(5, 5, 90);

      expect((await service().pressAlong(sightFrom(5, 5, 1, 0, 0)))?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:opened']);
    });

    it('lets the line of sight through where it carries no switch', async () => {
      groundAt(7, 5, 1, 'clicked');
      const wall = Terrain.create('壁', 1, 1, 2, 'stone', 'slab');
      wall.location = { name: 'table', x: 6 * GRID, y: 5 * GRID };
      table.appendChild(wall);
      await concealed(wall);
      lookOutOf(5, 5, 90);

      expect(TestBed.inject(TablePickService).faintAlong(sightFrom(5, 5, 85, 0, -EYE_Z))?.target.id).toBe(
        wall.identifier
      );
      expect((await service().pressAlong(sightFrom(5, 5, 85, 0, -EYE_Z)))?.outcome).toBe('pressed');
      expect(said).toEqual(['歩き手:clicked']);
    });
  });
});
