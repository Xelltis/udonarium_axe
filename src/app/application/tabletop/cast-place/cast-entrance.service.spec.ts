import { TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastEntranceService } from '@axe/application/tabletop/cast-place/cast-entrance.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { locationFor } from '@axe/domain/tabletop/cast-place/bench-standing';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';

describe('CastEntranceService', () => {
  let room: CastPlaceRoom;
  let castPlaces: CastPlaceService;
  let entrance: CastEntranceService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    castPlaces = TestBed.inject(CastPlaceService);
    entrance = TestBed.inject(CastEntranceService);
  });

  afterEach(() => {
    room.leave();
    vi.restoreAllMocks();
  });

  const apart = (a: GameCharacter, b: GameCharacter) => {
    const [from, to] = [room.cellOf(a), room.cellOf(b)];
    return Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1]));
  };

  it('brings a piece in beside those of its side, rather than beside the others', () => {
    const bench = room.place('bench', 0, 21, 6);
    const friend = room.piece('friend', 3, 3);
    const foe = room.piece('foe', 15, 15);
    foe.isNpc = true;
    const [hero, goblin] = [room.piece('hero', 0, 21, 1, bench), room.piece('goblin', 1, 21, 1, bench)];
    goblin.isNpc = true;

    expect(entrance.enter([hero])).toEqual([hero]);
    expect(entrance.enter([goblin])).toEqual([goblin]);

    expect([apart(hero, friend), apart(goblin, foe)]).toEqual([1, 1]);
    expect([hero, goblin].map((piece) => castPlaces.isInScene(piece))).toEqual([true, true]);
    expect([hero, goblin].map((piece) => piece.location.bench)).toEqual([undefined, undefined]);
  });

  it('brings a piece in on the storey those of its side are on', () => {
    const bench = room.place('bench', 0, 21, 6);
    layUpperFloor(TableSelecter.instance.viewTable!, { col: 2, row: 2, width: 3, height: 3 });
    const friend = room.piece('friend', 3, 3);
    const hero = room.piece('hero', 0, 21, 1, bench);
    const cellPx = TableSelecter.instance.viewTable!.gridSize;

    entrance.enter([hero]);
    expect([apart(hero, friend), hero.posZ]).toEqual([1, 0]);

    entrance.leave([hero]);
    friend.posZ = 2 * cellPx;
    entrance.enter([hero]);
    expect([apart(hero, friend), hero.posZ]).toEqual([1, 2 * cellPx]);
  });

  it('brings several in on the stage, each in a cell of its own', () => {
    const bench = room.place('bench', 0, 21, 6);
    room.place('stage', 8, 4, 2, 2);
    const coming = [0, 1, 2].map((col) => room.piece(`piece ${col}`, col, 21, 1, bench));

    entrance.enter(coming);

    const cells = coming.map((piece) => String(room.cellOf(piece)));
    expect(new Set(cells).size).toBe(3);
    for (const cell of cells) expect(['8,4', '9,4', '8,5', '9,5']).toContain(cell);
    expect(coming.every((piece) => castPlaces.isInScene(piece))).toBe(true);
  });

  it('brings them in on a stage of another table set on every table, as on one of this table', () => {
    const bench = room.place('bench', 0, 21, 6);
    room.placeOnEveryTable('stage', 8, 4, 2, 2);
    const coming = [0, 1].map((col) => room.piece(`piece ${col}`, col, 21, 1, bench));

    entrance.enter(coming);

    for (const piece of coming) expect(['8,4', '9,4', '8,5', '9,5']).toContain(String(room.cellOf(piece)));
    expect(coming.every((piece) => castPlaces.isInScene(piece))).toBe(true);
  });

  it('brings one in at the middle of a stage of another table set on every table, with no one in the scene', () => {
    const bench = room.place('bench', 0, 21, 6);
    room.placeOnEveryTable('stage', 4, 2, 9, 9);
    const coming = room.piece('coming', 0, 21, 1, bench);

    entrance.enter([coming]);

    expect(room.cellOf(coming)).toEqual([8, 6]);
  });

  it('shows a piece that waited on a bench only the master sees once it is in', () => {
    const bench = room.place('bench', 0, 21, 6);
    bench.benchSeenBy = 'gm';
    const piece = room.piece('piece', 0, 21);
    piece.location = locationFor(piece.location, bench);

    entrance.enter([piece]);

    expect(piece.location.name).toBe('table');
    expect(castPlaces.isInScene(piece)).toBe(true);
  });

  it('sends pieces back to the end of the bench, a mount with its rider in one place', () => {
    const bench = room.place('bench', 0, 21, 6);
    room.piece('waiting', 0, 21, 1, bench);
    const mount = room.piece('mount', 4, 4);
    mount.mountable = '1';
    const rider = room.piece('rider', 4, 4);
    rider.ridingOn = mount.identifier;

    const moved = entrance.leave([rider]);

    expect(new Set(moved)).toEqual(new Set([mount, rider]));
    expect([mount, rider].map((piece) => room.cellOf(piece))).toEqual([
      [1, 21],
      [1, 21],
    ]);
    expect([mount, rider].map((piece) => piece.location.bench)).toEqual([bench.identifier, bench.identifier]);
  });

  it('sends each to the bench that takes it, and leaves one no bench takes where it is', () => {
    const npcs = room.place('bench', 0, 21, 6);
    npcs.benchTakes = 'npc';
    const [hero, goblin] = [room.piece('hero', 4, 4), room.piece('goblin', 6, 4)];
    goblin.isNpc = true;

    expect(entrance.leave([hero, goblin])).toEqual([goblin]);

    expect(goblin.location.bench).toBe(npcs.identifier);
    expect(room.cellOf(hero)).toEqual([4, 4]);
  });

  it('lets a piece on the floor beside a stage go either way, onto the stage or back to the bench', () => {
    const bench = room.place('bench', 0, 21, 6);
    room.place('stage', 10, 10, 6, 3);
    const [aside, playing, waiting] = [
      room.piece('aside', 2, 2),
      room.piece('playing', 11, 11),
      room.piece('waiting', 0, 21, 1, bench),
    ];

    expect([aside, playing, waiting].map((piece) => castPlaces.movesOf(piece))).toEqual([
      ['enter', 'leave'],
      ['leave'],
      ['enter'],
    ]);

    expect(entrance.leave([aside])).toEqual([aside]);
    expect(aside.location.bench).toBe(bench.identifier);
  });

  it('moves no piece this seat may not', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [mine, theirs] = [room.piece('mine', 0, 21, 1, bench), room.piece('theirs', 1, 21, 1, bench)];
    vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockImplementation((object) => object !== theirs);
    room.seat(PeerRole.Player);

    expect([mine, theirs].map((piece) => castPlaces.movesOf(piece))).toEqual([['enter'], []]);
    expect(entrance.enter([mine, theirs])).toEqual([mine]);
    expect(castPlaces.movesOf(mine)).toEqual(['leave']);
    expect(theirs.location.bench).toBe(bench.identifier);
  });
});
