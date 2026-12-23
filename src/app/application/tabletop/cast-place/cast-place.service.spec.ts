import { TestBed } from '@angular/core/testing';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { CAST_CELL, type CastPlaceRoom, castPlaceRoom } from '@axe/testing/cast-place-room';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CastPlaceService', () => {
  let room: CastPlaceRoom;
  let castPlaces: CastPlaceService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    room = castPlaceRoom();
    castPlaces = TestBed.inject(CastPlaceService);
  });

  afterEach(() => room.leave());

  it('has a piece put down on a bench wait on it, and stands it in its place there', async () => {
    const bench = room.place('bench', 0, 21, 6);
    const piece = room.piece('piece', 3, 21);

    castPlaces.settle([piece]);

    expect(piece.location.bench).toBe(bench.identifier);
    expect(castPlaces.benchOf(piece)).toBe(bench);
    await vi.waitFor(() => expect(room.cellOf(piece)).toEqual([0, 21]));
  });

  it('takes a piece put down on the map off its bench, and closes the gap it left', async () => {
    const bench = room.place('bench', 0, 21, 6);
    const [left, stays] = [room.piece('left', 5, 5, 1, bench), room.piece('stays', 1, 21, 1, bench)];

    castPlaces.settle([left]);

    expect(left.location).toEqual({ name: 'table', x: 5 * CAST_CELL, y: 5 * CAST_CELL });
    await vi.waitFor(() => expect(room.cellOf(stays)).toEqual([0, 21]));
  });

  it('brings what a piece carries onto the bench with it, and settles a rider with its mount alone', () => {
    const bench = room.place('bench', 0, 21, 6);
    const mount = room.piece('mount', 2, 21);
    mount.mountable = '1';
    const rider = room.piece('rider', 9, 9);
    rider.ridingOn = mount.identifier;

    castPlaces.settle([rider]);
    expect(rider.location.bench).toBeUndefined();

    castPlaces.settle([mount]);
    expect([mount, rider].map((piece) => piece.location.bench)).toEqual([bench.identifier, bench.identifier]);
  });

  it('does not put a player’s piece on a bench only the master sees', () => {
    const bench = room.place('bench', 0, 21, 6);
    bench.benchSeenBy = 'gm';
    const piece = room.piece('piece', 3, 21);

    room.seat(PeerRole.Player);
    castPlaces.settle([piece]);
    expect(piece.location).toEqual({ name: 'table', x: 3 * CAST_CELL, y: 21 * CAST_CELL });
    expect(castPlaces.keepsCast()).toBe(false);

    room.seat(PeerRole.GameMaster);
    castPlaces.settle([piece]);
    expect(piece.location.name).toBe(CONCEALED_LOCATION);
    expect(castPlaces.keepsCast()).toBe(true);
  });

  it('sends a piece leaving the scene to a bench of another table set on every table, one of the table in view first', () => {
    const elsewhere = new GameTable();
    elsewhere.initialize();
    onTestFinished(() => elsewhere.destroy());
    const theirs = WhiteBoard.create('bench', 6, 1, 0.2);
    theirs.place = 'bench';
    elsewhere.appendChild(theirs);
    const piece = room.piece('piece', 3, 3);

    expect(castPlaces.benchFor(piece)).toBeNull();
    theirs.standsOnEveryTable = true;
    expect(castPlaces.benchFor(piece)).toBe(theirs);
    expect(castPlaces.places()).toEqual([theirs]);

    const own = room.place('bench', 0, 21, 6);
    expect(castPlaces.benchFor(piece)).toBe(own);
  });

  it('counts those on a stage of another table set on every table in the scene, and those off it out', () => {
    const [on, off] = [room.piece('on', 3, 3), room.piece('off', 12, 3)];

    room.placeOnEveryTable('stage', 2, 2, 6, 3);

    expect([on, off].map((piece) => castPlaces.isInScene(piece))).toEqual([true, false]);
  });

  it('leaves pieces alone on a table with no bench', () => {
    room.place('stage', 2, 2, 6, 3);
    const piece = room.piece('piece', 3, 3);
    const { location } = piece;

    castPlaces.settle([piece]);

    expect(piece.location).toBe(location);
  });

  it('counts who is in the scene: all but those waiting without a stage, and those on it with one', () => {
    const bench = room.place('bench', 0, 21, 6);
    const [on, off, waiting] = [room.piece('on', 3, 3), room.piece('off', 12, 3), room.piece('w', 0, 21, 1, bench)];
    const inScene = () => [on, off, waiting].map((piece) => castPlaces.isInScene(piece));

    expect(inScene()).toEqual([true, true, false]);

    const stage = room.place('stage', 2, 2, 6, 3);
    expect(inScene()).toEqual([true, false, false]);
    expect(castPlaces.standingOn(stage)).toEqual([on]);
    expect(castPlaces.standingOn(bench)).toEqual([waiting]);
  });
});
