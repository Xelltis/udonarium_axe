import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { EffectField } from '@axe/domain/effect/effect-field';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TriggerRepeat } from '@axe/domain/tabletop/trigger-event';
import { SwitchMarksService } from '@axe/features/tabletop/board-switch/switch-marks.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const GRID = 50;

describe('SwitchMarksService', () => {
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: TRANSLATE_FN,
          useValue: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key),
        },
      ],
    });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  function marks() {
    return TestBed.inject(SwitchMarksService).marks();
  }

  function touch(identifier: string): void {
    TestBed.inject(ObjectChangeService).notifyChanged(identifier);
  }

  function hang(host: TabletopObject | TableTrigger, label: string, face = '', repeat: TriggerRepeat = 'always') {
    const made = new BoardSwitch();
    made.initialize();
    made.face = face;
    made.write({ ...defaultSwitchDefinition(), label, repeat });
    host.appendChild(made);
    return made;
  }

  function wallAt(col: number, row: number): Terrain {
    const wall = Terrain.create('壁', 2, 1, 2, 'stone', 'slab');
    wall.location = { name: 'table', x: col * GRID, y: row * GRID };
    table.appendChild(wall);
    return wall;
  }

  it('marks the whole of a thing under it and each face of a block on the middle of the face', () => {
    const wall = wallAt(2, 2);
    const whole = hang(wall, '大広間のレバー');
    const east = hang(wall, '隠し通路', 'e');
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.location = { name: 'table', x: 300, y: 300 };
    hang(piece, '');

    const [onWall, onPiece] = marks();

    expect(onWall).toEqual({
      owner: wall.identifier,
      whole: { id: whole.identifier, label: '大広間のレバー', faded: false },
      faces: [
        {
          id: east.identifier,
          label: 'feature.boardSwitch.onFace {"label":"隠し通路","face":"feature.boardSwitch.face.e"}',
          faded: false,
          face: expect.objectContaining({ middle: { x: 200, y: 125, z: 50 } }),
        },
      ],
      middle: null,
    });
    expect(onPiece).toMatchObject({ owner: piece.identifier, whole: { label: 'feature.boardSwitch.unlabeled' } });
  });

  it('lists the faces of a block its top first and then its sides, in one order however they were hung', () => {
    const faceNamesOf = (labels: readonly string[]) =>
      labels.map((label) => /feature\.boardSwitch\.face\.(\w+)/.exec(label)?.[1] ?? label);
    const first = wallAt(2, 2);
    for (const face of ['w', 'top', 'n']) hang(first, face, face);
    const second = wallAt(6, 2);
    for (const face of ['n', 'w', 'top']) hang(second, face, face);

    const [one, two] = marks().map((host) => faceNamesOf(host.faces.map((mark) => mark.label)));

    expect(one[0]).toBe('top');
    expect([...one].sort()).toEqual(['n', 'top', 'w']);
    expect(two).toEqual(one);
  });

  it('puts the mark of a thing the table draws no box round on its middle', () => {
    const field = new EffectField();
    field.initialize();
    field.location = { name: 'table', x: 100, y: 100 };
    field.size = 2;
    hang(field, '毒の沼');

    expect(marks()[0]).toMatchObject({ whole: { label: '毒の沼' }, middle: { x: 150, y: 150, z: 0 } });
  });

  it('fades a switch spent or stopped, and leaves out one taken off, painted ground and what is off the table', () => {
    const wall = wallAt(2, 2);
    const spent = hang(wall, '一度だけ', '', 'once');
    spent.spent = true;
    const stopped = hang(wall, '止めた', 'n');
    stopped.disabled = true;
    hang(wall, '外した', 's').retired = true;
    const ground = new TableTrigger();
    ground.initialize();
    table.appendChild(ground);
    hang(ground, '床');
    const away = GameCharacter.create('墓場', 1, '');
    away.location = { name: 'graveyard', x: 0, y: 0 };
    hang(away, '遠く');

    const [onWall, ...rest] = marks();

    expect(rest).toEqual([]);
    expect(onWall.whole).toMatchObject({ label: '一度だけ', faded: true });
    expect(onWall.faces.map((mark) => [mark.label, mark.faded])).toEqual([
      ['feature.boardSwitch.onFace {"label":"止めた","face":"feature.boardSwitch.face.n"}', true],
    ]);
  });

  it('follows a switch as it changes, and the block as it moves', () => {
    const wall = wallAt(2, 2);
    const east = hang(wall, '隠し通路', 'e');
    expect(marks()[0].faces[0].face.middle).toMatchObject({ x: 200, y: 125 });

    wall.location = { name: 'table', x: 4 * GRID, y: 2 * GRID };
    touch(wall.identifier);
    expect(marks()[0].faces[0].face.middle).toMatchObject({ x: 300, y: 125 });

    east.write({ ...east.def, label: '裏口' });
    touch(east.identifier);
    expect(marks()[0].faces[0].label).toContain('裏口');
  });

  it('marks nothing for a player, nor for a master who hid the marks', () => {
    hang(wallAt(2, 2), 'レバー');
    expect(marks()).toHaveLength(1);

    TestBed.inject(PieceOverlayPreferenceService).toggleSwitchMarks();
    expect(marks()).toEqual([]);

    TestBed.inject(PieceOverlayPreferenceService).toggleSwitchMarks();
    PeerCursor.myCursor.role = PeerRole.Player;
    touch(PeerCursor.myCursor.identifier);
    expect(marks()).toEqual([]);
  });

  describe('the faint marks of what is put out of sight', () => {
    function faintMarks() {
      return TestBed.inject(SwitchMarksService).faintMarks();
    }

    function rangeAt(x: number, y: number, solid: boolean): RangeArea {
      const range = RangeArea.create('射程', 1, 2, 0.5);
      range.type = 'CIRCLE';
      range.solidKind = solid ? 'sphere' : '';
      range.location = { name: 'table', x, y };
      return range;
    }

    it('marks a ruler, an effect and a range standing up at their middles, and a flat range not', async () => {
      const ruler = TableRuler.create('物差し', { from: { x: 100, y: 100, z: 0 }, to: { x: 300, y: 100, z: 0 } });
      const lever = hang(ruler, '目盛りのレバー');
      const field = new EffectField();
      field.initialize();
      field.location = { name: 'table', x: 400, y: 400 };
      const standing = rangeAt(200, 300, true);
      const flat = rangeAt(500, 300, false);
      const concealment = TestBed.inject(ConcealmentService);
      for (const thing of [ruler, field, standing, flat]) concealment.conceal(thing);
      await Promise.resolve();

      const marked = new Map(faintMarks().map((mark) => [mark.owner, mark]));

      expect(marked.get(ruler.identifier)).toEqual({
        owner: ruler.identifier,
        mark: { id: lever.identifier, label: '目盛りのレバー', faded: false },
        pressable: true,
        middle: { x: 200, y: 100, z: 0 },
      });
      expect(marked.get(field.identifier)).toMatchObject({
        mark: { label: 'feature.boardSwitch.faintMark' },
        pressable: false,
      });
      expect(marked.get(standing.identifier)).toMatchObject({ mark: { label: '射程' }, middle: { x: 200, y: 300 } });
      expect(marked.has(flat.identifier)).toBe(false);
      expect(marks()).toEqual([]);
    });

    it('names a switch that only listens, and has nothing to press of it', async () => {
      const ruler = TableRuler.create('物差し', { from: { x: 100, y: 100, z: 0 }, to: { x: 300, y: 100, z: 0 } });
      const listens = hang(ruler, '耳');
      listens.write({ ...listens.def, when: ['heard'], heard: { ...listens.def.heard, words: [newSwitchWord('鍵')] } });
      TestBed.inject(ConcealmentService).conceal(ruler);
      await Promise.resolve();

      expect(faintMarks()).toMatchObject([{ mark: { label: '耳' }, pressable: false }]);
    });

    it('shows none to a player it is not drawn for, nor while the seat hides what is out of sight', async () => {
      const ruler = TableRuler.create('物差し', { from: { x: 100, y: 100, z: 0 }, to: { x: 300, y: 100, z: 0 } });
      TestBed.inject(ConcealmentService).conceal(ruler);
      await Promise.resolve();
      expect(faintMarks()).toHaveLength(1);

      TestBed.inject(PieceOverlayPreferenceService).toggleFaintConcealed();
      expect(faintMarks()).toEqual([]);
      TestBed.inject(PieceOverlayPreferenceService).toggleFaintConcealed();

      PeerCursor.myCursor.role = PeerRole.Player;
      touch(PeerCursor.myCursor.identifier);
      expect(faintMarks()).toEqual([]);
    });
  });
});
