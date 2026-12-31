import { TestBed } from '@angular/core/testing';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { SolidRangeService } from '@axe/application/tabletop/solid-range.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RangeArea } from '@axe/domain/tabletop/range';
import { surfaceFrame } from '@axe/domain/tabletop/surface-space';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('PieceTargetService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });

  function service(): PieceTargetService {
    return TestBed.inject(PieceTargetService);
  }

  it('puts the mark on a piece and takes it off again, and says so each time', () => {
    const piece = GameCharacter.create('コマ', 1, '');
    const signal = TestBed.inject(UiSignalService).targetChange;

    service().toggle(piece);
    expect(piece.targeted).toBe(true);
    expect(signal()).toEqual({ identifier: piece.identifier, className: piece.aliasName });

    service().toggle(piece);
    expect(piece.targeted).toBe(false);
  });

  it('takes the mark off everything at once', () => {
    const one = GameCharacter.create('一', 1, '');
    const two = GameCharacter.create('二', 1, '');
    service().toggle(one);
    service().toggle(two);
    expect(service().anything()).toBe(true);

    service().clear();

    expect(one.targeted).toBe(false);
    expect(two.targeted).toBe(false);
    expect(service().anything()).toBe(false);
  });

  it('finds nothing aimed at while every marked piece is off the table, and the mark again once one is back', () => {
    const piece = GameCharacter.create('コマ', 1, '');
    service().toggle(piece);

    piece.setLocation(CONCEALED_LOCATION);
    expect(piece.targeted).toBe(true);
    expect(service().anything()).toBe(false);

    piece.setLocation('graveyard');
    expect(service().anything()).toBe(false);

    piece.setLocation('table');
    expect(service().anything()).toBe(true);
  });

  it('aims at exactly the pieces given, and at nothing else', () => {
    const one = GameCharacter.create('一', 1, '');
    const two = GameCharacter.create('二', 1, '');
    const three = GameCharacter.create('三', 1, '');
    service().toggle(one);

    service().setOnly([two, three]);

    expect([one.targeted, two.targeted, three.targeted]).toEqual([false, true, true]);
  });

  it('lets go of the targets of an effect being picked as it takes every aim off', () => {
    const picking = TestBed.inject(EffectTargetingService);
    const cancelled = vi.spyOn(picking, 'cancel');
    const piece = GameCharacter.create('コマ', 1, '');
    service().toggle(piece);

    service().clear();

    expect(cancelled).toHaveBeenCalledOnce();
    expect(piece.targeted).toBe(false);
  });

  describe('aiming at what a range takes in', () => {
    function circleAt(x: number, y: number): RangeArea {
      const range = RangeArea.create('円', 1, 2, 50);
      range.type = 'CIRCLE';
      range.location = { name: 'table', x, y };
      return range;
    }

    function standOnSouthWall(piece: GameCharacter): void {
      const dims = { widthPx: 1000, depthPx: 1000, wallHeightPx: 500 };
      const pieces = TestBed.inject(TablePiecesService);
      const footOf = pieces.footOf.bind(pieces);
      vi.spyOn(pieces, 'footOf').mockImplementation((one) =>
        one === piece ? { surface: 'south-wall', x: 0, y: 0, height: 0 } : footOf(one)
      );
      const surfaceOf = pieces.surfaceOf.bind(pieces);
      vi.spyOn(pieces, 'surfaceOf').mockImplementation((one) => (one === piece ? 'south-wall' : surfaceOf(one)));
      vi.spyOn(TestBed.inject(TableSurfaceService), 'frameOf').mockImplementation((surface) =>
        surface === 'south-wall' ? surfaceFrame('south-wall', dims) : null
      );
    }

    it('takes in a piece on a wall where its body stands out from the wall, for a range standing up', () => {
      const range = circleAt(0, 0);
      vi.spyOn(range, 'isSolid', 'get').mockReturnValue(true);
      const onWall = GameCharacter.create('壁', 1, '');
      onWall.location = { name: 'table', x: 0, y: 0 };
      standOnSouthWall(onWall);
      const placed = vi.spyOn(TestBed.inject(SolidRangeService), 'placedOf');

      placed.mockReturnValue({
        solid: { kind: 'sphere', centre: { x: 975, y: 975, z: 475 }, radius: 40 },
        origin: { x: 975, y: 975, z: 475 },
      } as never);
      service().targetInsideRange(range, 50);
      expect(onWall.targeted).toBe(true);

      placed.mockReturnValue({
        solid: { kind: 'sphere', centre: { x: 25, y: 25, z: 25 }, radius: 40 },
        origin: { x: 25, y: 25, z: 25 },
      } as never);
      service().targetInsideRange(range, 50);
      expect(onWall.targeted).toBe(false);
      range.destroy();
    });

    it('takes in a piece on a wall where its feet stand out from the wall, for a range laid on the table', () => {
      const onWall = GameCharacter.create('壁', 1, '');
      onWall.location = { name: 'table', x: 0, y: 0 };
      standOnSouthWall(onWall);

      const byFeet = circleAt(975, 990);
      service().targetInsideRange(byFeet, 50);
      expect(onWall.targeted).toBe(true);
      byFeet.destroy();

      const byFace = circleAt(25, 25);
      service().targetInsideRange(byFace, 50);
      expect(onWall.targeted).toBe(false);
      byFace.destroy();
    });

    it('picks the nearest a range laid on the table takes in by where each piece’s feet stand, one on a wall too', () => {
      const onWall = GameCharacter.create('壁', 1, '');
      onWall.location = { name: 'table', x: 0, y: 0 };
      standOnSouthWall(onWall);
      const onFloor = GameCharacter.create('床', 1, '');
      onFloor.location = { name: 'table', x: 980, y: 965 };
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);
      const range = circleAt(975, 990);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([onWall.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('takes in the pieces of the storey it is laid on, and none over or under that', () => {
      const table = new GameTable();
      table.gridSize = 50;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      layUpperFloor(table, { col: 0, row: 0, width: 12, height: 12 });
      const [low, high] = [0, 100].map((posZ) => {
        const piece = GameCharacter.create('コマ', 1, '');
        piece.location = { name: 'table', x: 275, y: 275 };
        piece.posZ = posZ;
        return piece;
      });
      const range = circleAt(300, 300);
      const taken = () => [low.targeted, high.targeted];

      service().targetInsideRange(range, 50);
      expect(taken()).toEqual([true, false]);
      range.posZ = 100;
      service().targetInsideRange(range, 50);
      expect(taken()).toEqual([false, true]);
      range.destroy();
      table.destroy();
    });

    it('passes over the piece a range follows, and takes it in where the range is set to', () => {
      const range = circleAt(300, 300);
      const caster = GameCharacter.create('術者', 1, '');
      caster.location = { name: 'table', x: 275, y: 275 };
      const inside = GameCharacter.create('中', 1, '');
      inside.location = { name: 'table', x: 325, y: 275 };
      range.followingCharacterIdentifier = caster.identifier;

      service().targetInsideRange(range, 50);
      expect([caster.targeted, inside.targeted]).toEqual([false, true]);

      range.takesInFollowed = true;
      service().targetInsideRange(range, 50);
      expect([caster.targeted, inside.targeted]).toEqual([true, true]);

      range.takesInFollowed = false;
      service().targetInsideRange(range, 50);
      expect([caster.targeted, inside.targeted]).toEqual([false, true]);
      range.destroy();
    });

    it('takes in every piece a range that follows none covers, whatever it is set to', () => {
      const range = circleAt(300, 300);
      const inside = GameCharacter.create('中', 1, '');
      inside.location = { name: 'table', x: 275, y: 275 };

      service().targetInsideRange(range, 50);

      expect(inside.targeted).toBe(true);
      range.destroy();
    });

    it('passes over the piece a range standing up follows, and takes it in where the range is set to', () => {
      const range = circleAt(0, 0);
      vi.spyOn(range, 'isSolid', 'get').mockReturnValue(true);
      const caster = GameCharacter.create('術者', 1, '');
      caster.location = { name: 'table', x: 500, y: 500 };
      const inside = GameCharacter.create('中', 1, '');
      inside.location = { name: 'table', x: 550, y: 500 };
      range.followingCharacterIdentifier = caster.identifier;
      vi.spyOn(TestBed.inject(SolidRangeService), 'placedOf').mockReturnValue({
        origin: { x: 525, y: 525, z: 0 },
      } as never);
      vi.spyOn(service() as unknown as { takenIntoSolid(): GameCharacter[] }, 'takenIntoSolid').mockReturnValue([
        caster,
        inside,
      ]);

      service().targetInsideRange(range, 50);
      expect([caster.targeted, inside.targeted]).toEqual([false, true]);

      range.takesInFollowed = true;
      service().targetInsideRange(range, 50);
      expect([caster.targeted, inside.targeted]).toEqual([true, true]);
      range.destroy();
    });

    it('aims at the pieces a circle takes in, and takes the aim off the rest and off pieces out of the fight', () => {
      const range = circleAt(300, 300);
      const inside = GameCharacter.create('中', 1, '');
      inside.location = { name: 'table', x: 325, y: 275 };
      const outside = GameCharacter.create('外', 1, '');
      outside.location = { name: 'table', x: 600, y: 600 };
      outside.targeted = true;
      const resting = GameCharacter.create('除外', 1, '');
      resting.location = { name: 'table', x: 300, y: 300 };
      resting.offField = '1';

      service().targetInsideRange(range, 50);

      expect([inside.targeted, outside.targeted, resting.targeted]).toEqual([true, false, false]);
      range.destroy();
    });

    it('picks the nearest of what it takes in for an effect held ready that takes one, whatever order the room holds them in', () => {
      const range = circleAt(300, 300);
      const edge = GameCharacter.create('端', 1, '');
      edge.location = { name: 'table', x: 340, y: 275 };
      const middle = GameCharacter.create('中央', 1, '');
      middle.location = { name: 'table', x: 275, y: 275 };
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([middle.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('takes pieces as near to a millionth of a pixel as one, picking the first in the room', () => {
      const range = circleAt(300, 300);
      const first = GameCharacter.create('先', 1, '');
      first.location = { name: 'table', x: 295 + 1e-9, y: 275 };
      const second = GameCharacter.create('後', 1, '');
      second.location = { name: 'table', x: 255, y: 275 };
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([first.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('measures what a range standing up takes in from where it is cast from, not where it was last written down', () => {
      const range = circleAt(0, 0);
      vi.spyOn(range, 'isSolid', 'get').mockReturnValue(true);
      const byOrigin = GameCharacter.create('起点のそば', 1, '');
      byOrigin.location = { name: 'table', x: 500, y: 500 };
      const byWritten = GameCharacter.create('保存位置のそば', 1, '');
      byWritten.location = { name: 'table', x: 25, y: 25 };
      vi.spyOn(TestBed.inject(SolidRangeService), 'placedOf').mockReturnValue({
        origin: { x: 525, y: 525, z: 0 },
      } as never);
      vi.spyOn(service() as unknown as { takenIntoSolid(): GameCharacter[] }, 'takenIntoSolid').mockReturnValue([
        byWritten,
        byOrigin,
      ]);
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([byOrigin.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('measures what a range standing up takes in through the room, a piece flying beside it nearer than one far below it', () => {
      const range = circleAt(0, 0);
      vi.spyOn(range, 'isSolid', 'get').mockReturnValue(true);
      const below = GameCharacter.create('真下', 1, '');
      below.location = { name: 'table', x: 475, y: 475 };
      const beside = GameCharacter.create('横の空中', 1, '');
      beside.location = { name: 'table', x: 525, y: 475 };
      beside.altitude = 3;
      vi.spyOn(TestBed.inject(SolidRangeService), 'placedOf').mockReturnValue({
        origin: { x: 500, y: 500, z: 175 },
      } as never);
      vi.spyOn(service() as unknown as { takenIntoSolid(): GameCharacter[] }, 'takenIntoSolid').mockReturnValue([
        below,
        beside,
      ]);
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([beside.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('measures what a range laid on the table takes in across the table alone, however high each flies', () => {
      const range = circleAt(300, 300);
      const overhead = GameCharacter.create('真上の空', 1, '');
      overhead.location = { name: 'table', x: 275, y: 275 };
      overhead.altitude = 5;
      const aside = GameCharacter.create('横の地面', 1, '');
      aside.location = { name: 'table', x: 300, y: 275 };
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([overhead.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('measures a range standing up to the middle of a tall piece, not its feet', () => {
      const range = circleAt(0, 0);
      vi.spyOn(range, 'isSolid', 'get').mockReturnValue(true);
      const giant = GameCharacter.create('巨人', 4, '');
      giant.location = { name: 'table', x: 400, y: 400 };
      const flier = GameCharacter.create('飛ぶ', 1, '');
      flier.location = { name: 'table', x: 525, y: 475 };
      flier.altitude = 3;
      vi.spyOn(TestBed.inject(SolidRangeService), 'placedOf').mockReturnValue({
        origin: { x: 500, y: 500, z: 100 },
      } as never);
      vi.spyOn(service() as unknown as { takenIntoSolid(): GameCharacter[] }, 'takenIntoSolid').mockReturnValue([
        flier,
        giant,
      ]);
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(range, 50);

      expect(targeting.picks()).toEqual([giant.identifier]);
      targeting.cancel();
      range.destroy();
    });

    it('takes in pieces as far off as its length counts squares, in the squares it is given', () => {
      const range = circleAt(300, 300);
      const twoSquaresOff = GameCharacter.create('二マス先', 1, '');
      twoSquaresOff.location = { name: 'table', x: 425, y: 275 };

      service().targetInsideRange(range, 50);
      expect(twoSquaresOff.targeted).toBe(false);

      service().targetInsideRange(range, 100);
      expect(twoSquaresOff.targeted).toBe(true);
      range.destroy();
    });
  });

  describe('aiming at what a range standing up off the table takes in', () => {
    const GRID = 50;

    beforeEach(() => {
      const table = new GameTable();
      table.width = 20;
      table.height = 20;
      table.gridSize = GRID;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
    });

    afterEach(() => {
      for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    });

    function pieceAt(col: number, row: number, altitude = 0): GameCharacter {
      const piece = GameCharacter.create('コマ', 1, '');
      piece.location = { name: 'table', x: col * GRID, y: row * GRID };
      piece.altitude = altitude;
      return piece;
    }

    function standing(type: string, kind: RangeArea['solidKind'], more: (range: RangeArea) => void): RangeArea {
      const range = RangeArea.create('立体', 3, 2, 100);
      range.type = type;
      range.solidKind = kind;
      more(range);
      const table = ObjectStore.instance.get<GameTable>(TableSelecter.instance.viewTableIdentifier)!;
      table.appendChild(range);
      return range;
    }

    it('takes in a piece on the ground under a low column and leaves one flying over it, and both once it is tall', () => {
      const column = standing('CIRCLE', 'column', (range) => {
        range.location = { name: 'table', x: 5.5 * GRID, y: 5.5 * GRID };
        range.columnHeight = 2;
      });
      const grounded = pieceAt(5, 6);
      const flying = pieceAt(6, 5, 3);

      service().targetInsideRange(column, GRID);
      expect([grounded.targeted, flying.targeted]).toEqual([true, false]);

      column.columnHeight = 4;
      TestBed.inject(ObjectChangeService).notifyChanged(column.identifier);
      service().targetInsideRange(column, GRID);
      expect([grounded.targeted, flying.targeted]).toEqual([true, true]);
    });

    it('picks the piece whose body comes nearest to where it is cast from, a tall one beside as near as it stands across', () => {
      const column = standing('CIRCLE', 'column', (range) => {
        range.location = { name: 'table', x: 5.5 * GRID, y: 5.5 * GRID };
        range.columnHeight = 6;
      });
      const giant = GameCharacter.create('巨人', 4, '');
      giant.location = { name: 'table', x: 5.5 * GRID + 50 - 2 * GRID, y: 5.5 * GRID - 2 * GRID };
      const imp = GameCharacter.create('小鬼', 1, '');
      imp.location = { name: 'table', x: 5.5 * GRID - 60 - GRID / 2, y: 5.5 * GRID - GRID / 2 };
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);

      service().targetInsideRange(column, GRID);

      expect(targeting.picks()).toEqual([giant.identifier]);
      targeting.cancel();
    });

    it('takes in only the pieces a cone pointed up reaches, whatever lies under it on the ground', () => {
      const cone = standing('CORN', 'cone', (range) => {
        range.location = { name: 'table', x: 5 * GRID, y: 5.5 * GRID };
        range.length = 6;
        range.width = 2;
        range.aimPitch = 45;
        range.altitude = 0.5;
      });
      const overhead = pieceAt(8, 5, 3);
      const underneath = pieceAt(8, 5);

      service().targetInsideRange(cone, GRID);

      expect([overhead.targeted, underneath.targeted]).toEqual([true, false]);
    });
  });

  it('names the pieces on the table aimed at, read again as aims and places change', () => {
    const onTable = GameCharacter.create('卓', 1, '');
    onTable.location = { name: 'table', x: 0, y: 0 };
    const away = GameCharacter.create('墓', 1, '');
    away.location = { name: 'graveyard', x: 0, y: 0 };
    expect(service().onTable()).toEqual([]);

    service().toggle(onTable);
    service().toggle(away);
    expect(service().onTable()).toEqual([onTable]);

    onTable.location.name = 'graveyard';
    TestBed.inject(ObjectChangeService).notifyChanged(onTable.identifier);
    expect(service().onTable()).toEqual([]);
  });

  it('names the pieces it may aim at without pressing them: on the table, in the fight, and seen', () => {
    const fighting = GameCharacter.create('戦', 1, '');
    fighting.location = { name: 'table', x: 0, y: 0 };
    const resting = GameCharacter.create('休', 1, '');
    resting.location = { name: 'table', x: 50, y: 0 };
    resting.offField = '1';
    const away = GameCharacter.create('墓', 1, '');
    away.location = { name: 'graveyard', x: 0, y: 0 };
    const unseen = GameCharacter.create('影', 1, '');
    unseen.location = { name: 'table', x: 100, y: 0 };
    vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation((piece) => piece !== unseen);

    expect(service().aimable()).toEqual([fighting]);

    resting.offField = '';
    TestBed.inject(ObjectChangeService).notifyChanged(resting.identifier);
    expect(service().aimable()).toEqual([fighting, resting]);
    for (const piece of [fighting, resting, away, unseen]) piece.destroy();
  });

  describe('a piece kept from every aim', () => {
    const made: GameCharacter[] = [];
    const on = (name: string, x: number) => {
      const one = GameCharacter.create(name, 1, '');
      one.location = { name: 'table', x, y: 0 };
      made.push(one);
      return one;
    };
    afterEach(() => {
      for (const piece of made.splice(0)) piece.destroy();
    });

    it('is left out of what it may aim at while kept so, and taken back once it may be aimed at again', () => {
      const foe = on('敵', 0);
      const memo = on('メモ', 50);
      expect(service().aimable()).toEqual([foe, memo]);

      const changes = TestBed.inject(ObjectChangeService);
      service().setUntargetable(memo, true);
      changes.notifyChanged(memo.identifier);
      expect(service().mayAimAt(memo)).toBe(false);
      expect(service().aimable()).toEqual([foe]);

      service().setUntargetable(memo, false);
      changes.notifyChanged(memo.identifier);
      expect(service().aimable()).toEqual([foe, memo]);
    });

    it('takes the aim off as it is kept so, saying so, and brings no aim back once it may be aimed at again', () => {
      const memo = on('メモ', 0);
      const signal = TestBed.inject(UiSignalService).targetChange;
      service().toggle(memo);
      expect(service().onTable()).toEqual([memo]);

      service().setUntargetable(memo, true);
      expect([memo.targeted, service().onTable(), service().anything()]).toEqual([false, [], false]);
      expect(signal()).toEqual({ identifier: memo.identifier, className: memo.aliasName });

      service().setUntargetable(memo, false);
      expect(memo.targeted).toBe(false);
    });

    it('takes no aim from a press, a set of pieces, a key or a range', () => {
      const foe = on('敵', 0);
      const memo = on('メモ', 50);
      service().setUntargetable(memo, true);

      service().toggle(memo);
      service().setOnly([foe, memo]);
      expect([foe.targeted, memo.targeted]).toEqual([true, false]);

      expect(service().aimNext(foe, 1)).toBeNull();
      const range = RangeArea.create('円', 1, 2, 50);
      range.type = 'CIRCLE';
      range.location = { name: 'table', x: 25, y: 25 };
      service().targetInsideRange(range, 50);
      expect([foe.targeted, memo.targeted]).toEqual([true, false]);
      range.destroy();
    });

    it('is taken out of what an effect held ready is cast at as it is kept so', () => {
      const memo = on('メモ', 0);
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);
      service().setOnly([memo]);
      expect(targeting.picks()).toEqual([memo.identifier]);

      service().setUntargetable(memo, true);

      expect([targeting.picks(), memo.targeted]).toEqual([[], false]);
      targeting.cancel();
    });
  });

  it('aims at the pieces of the other side from a piece one at a time, nearest first, on and back, each alone', () => {
    const on = (name: string, x: number, side: string) => {
      const one = GameCharacter.create(name, 1, '');
      one.location = { name: 'table', x, y: 0 };
      one.battleSide = side;
      return one;
    };
    const hero = on('勇者', 0, 'left');
    const ally = on('仲間', 50, 'left');
    const near = on('近', 100, 'right');
    const far = on('遠', 300, 'right');

    expect(service().aimNext(hero, 1)).toBe(near);
    expect(service().aimNext(hero, 1)).toBe(far);
    expect(service().aimNext(hero, 1)).toBe(near);
    expect(service().aimNext(hero, -1)).toBe(far);
    expect([hero, ally, near, far].filter((piece) => piece.targeted)).toEqual([far]);
    for (const piece of [hero, ally, near, far]) piece.destroy();
  });

  describe('the order a key aims in', () => {
    const made: GameCharacter[] = [];
    const on = (name: string, x: number, side = '', y = 0) => {
      const one = GameCharacter.create(name, 1, '');
      one.location = { name: 'table', x, y };
      one.battleSide = side;
      made.push(one);
      return one;
    };
    afterEach(() => {
      for (const piece of made.splice(0)) piece.destroy();
    });

    it('takes a part with no side of its own as standing on its body’s side, and passes over the parts of the piece it goes from', () => {
      const hero = on('勇者', 0, 'left');
      const dragon = on('竜', 300, 'right');
      const head = on('頭', 300);
      head.ridingOn = dragon.identifier;
      head.rideSeat = 'part';
      const tail = on('尾', 300);
      tail.ridingOn = dragon.identifier;
      tail.rideSeat = 'part';

      expect(service().aimOrderFrom(hero)).toEqual([dragon, head, tail]);
      expect(service().sideOf(head)).toBe('right');
      expect(service().aimOrderFrom(head)).not.toContain(dragon);
      expect(service().aimOrderFrom(head)).not.toContain(tail);
    });

    it('leaves a part taken out of the lineup out, whatever side its body stands on', () => {
      const dragon = on('竜', 300, 'right');
      const wing = on('翼', 300, 'none');
      wing.ridingOn = dragon.identifier;
      wing.rideSeat = 'part';

      expect(service().sideOf(wing)).toBeNull();
    });

    it('aims from a body on no side at every piece but its own parts, which stand where it stands', () => {
      const golem = on('ゴーレム', 0);
      const arm = on('腕', 0);
      arm.ridingOn = golem.identifier;
      arm.rideSeat = 'part';
      const goblin = on('ゴブリン', 100);

      expect(service().aimOrderFrom(golem)).toEqual([goblin]);
    });

    it('measures a piece on a wall or a board from its middle where that face stands in the room, at the height it stands at', () => {
      const hero = on('勇者', 0, 'left', 0);
      const onFloor = on('床', 300, 'right', 300);
      const onWall = on('壁', 0, 'right', 0);
      const flying = on('空', 0, 'right', 0);
      flying.altitude = 10;
      const dims = { widthPx: 1000, depthPx: 1000, wallHeightPx: 500 };
      const pieces = TestBed.inject(TablePiecesService);
      const footOf = pieces.footOf.bind(pieces);
      vi.spyOn(pieces, 'footOf').mockImplementation((piece) =>
        piece === onWall ? { surface: 'south-wall', x: 0, y: 0, height: 0 } : footOf(piece)
      );
      const surfaceOf = pieces.surfaceOf.bind(pieces);
      vi.spyOn(pieces, 'surfaceOf').mockImplementation((piece) => (piece === onWall ? 'south-wall' : surfaceOf(piece)));
      vi.spyOn(TestBed.inject(TableSurfaceService), 'frameOf').mockImplementation((surface) =>
        surface === 'south-wall' ? surfaceFrame('south-wall', dims) : null
      );

      expect(service().aimOrderFrom(hero)).toEqual([onFloor, flying, onWall]);
    });

    it('takes a tall piece as near as a small one standing as far across the table, measured to the nearest of its body', () => {
      const hero = on('勇者', 0, 'left');
      const tall = GameCharacter.create('巨人', 6, '');
      tall.location = { name: 'table', x: -100 - 150 + 25, y: -150 + 25 };
      tall.battleSide = 'right';
      made.push(tall);
      const small = on('小さい', 100, 'right');

      expect(service().aimOrderFrom(hero)).toEqual([tall, small]);
    });

    it('takes a piece flying over another as far as the gap from its feet down to the other’s head', () => {
      const hero = on('勇者', 0, 'left');
      const overhead = on('真上', 0, 'right', 0);
      overhead.altitude = 4;
      const beside = on('隣', 175, 'right');

      expect(service().aimOrderFrom(hero)).toEqual([overhead, beside]);
    });

    it('passes over the caster of an effect held ready, which it cannot be cast at', () => {
      const hero = on('勇者', 0, 'left');
      const caster = on('術者', 50, 'right');
      const foe = on('敵', 100, 'right');
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'single';
      targeting.begin(preset);
      targeting.setCaster(caster.identifier);

      expect(service().aimOrderFrom(hero)).toEqual([foe]);
      targeting.cancel();
    });

    it('lets go of a piece from what an effect held ready is cast at, leaving an area where it is centred', () => {
      const near = on('近', 100, 'right');
      const next = on('次', 150, 'right');
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      preset.targeting = 'multi';
      preset.areaRadius = 2;
      preset.maxTargets = 5;
      targeting.begin(preset);
      service().setOnly([near]);

      service().letGo(next);

      expect(targeting.epicenter()).toBe(near.identifier);
      expect(targeting.picks()).toContain(near.identifier);
      expect(targeting.picks()).not.toContain(next.identifier);
      expect(next.targeted).toBe(false);
      targeting.cancel();
    });

    it('lets go of a piece aimed at while an effect is held ready though it is none of the picks, as one ticked from the remote', () => {
      const fallen = on('倒れた', 50, 'left');
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      targeting.begin(preset);
      fallen.targeted = true;

      service().letGo(fallen);

      expect(fallen.targeted).toBe(false);
      targeting.cancel();
    });

    it('measures a piece on a board from its middle on the board where the board stands', () => {
      const hero = on('勇者', 0, 'left', 0);
      const onFloor = on('床', 200, 'right', 0);
      const onBoard = on('板', 0, 'right', 0);
      const pieces = TestBed.inject(TablePiecesService);
      const footOf = pieces.footOf.bind(pieces);
      vi.spyOn(pieces, 'footOf').mockImplementation((piece) =>
        piece === onBoard ? { surface: 'board-1', x: 0, y: 0, height: 0 } : footOf(piece)
      );
      const surfaceOf = pieces.surfaceOf.bind(pieces);
      vi.spyOn(pieces, 'surfaceOf').mockImplementation((piece) => (piece === onBoard ? 'board-1' : surfaceOf(piece)));
      vi.spyOn(TestBed.inject(TableSurfaceService), 'frameOf').mockImplementation((surface) =>
        surface === 'board-1'
          ? {
              origin: { x: 210, y: 0, z: 0 },
              u: { x: 1, y: 0, z: 0 },
              v: { x: 0, y: 1, z: 0 },
              normal: { x: 0, y: 0, z: 1 },
            }
          : null
      );

      expect(service().aimOrderFrom(hero)).toEqual([onFloor, onBoard]);
    });

    it('takes the pieces aimed at while an effect is held ready as its picks, the marks following them', () => {
      const hero = on('勇者', 0, 'left');
      const foe = on('敵', 100, 'right');
      const other = on('他', 200, 'right');
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = new EffectPreset();
      preset.initialize();
      targeting.begin(preset);

      service().toggle(foe);
      expect([targeting.picks(), foe.targeted]).toEqual([[foe.identifier], true]);
      service().setOnly([other]);
      expect([targeting.picks(), foe.targeted, other.targeted]).toEqual([[other.identifier], false, true]);
      expect(service().aimNext(hero, 1)).toBe(foe);
      expect(targeting.picks()).toEqual([foe.identifier]);
      targeting.cancel();
    });
  });
});
