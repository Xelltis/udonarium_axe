import { TestBed } from '@angular/core/testing';
import { type MoveWarden, MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import {
  POINTED_PIECE_COLOUR,
  pointedLookOf,
  PointedPieceService,
} from '@axe/application/tabletop/pointed-piece.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PointedPieceService', () => {
  let pointing: PointedPieceService;
  let wardens: MoveWardenService;
  let pieces: GameCharacter[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    pointing = TestBed.inject(PointedPieceService);
    wardens = TestBed.inject(MoveWardenService);
    pieces = [GameCharacter.create('勇者', 1, ''), GameCharacter.create('戦士', 1, '')];
  });

  afterEach(() => {
    wardens.current = null;
    for (const piece of pieces) piece.destroy();
  });

  it('tells whether a piece is the one pointed out', () => {
    const [hero, warrior] = pieces;
    expect([pointing.isPointed(hero), pointing.isPointed(warrior)]).toEqual([false, false]);

    pointing.point(hero);
    expect([pointing.piece(), pointing.isPointed(hero), pointing.isPointed(warrior)]).toEqual([hero, true, false]);

    pointing.point(null);
    expect([pointing.piece(), pointing.isPointed(hero)]).toEqual([null, false]);
  });

  it('follows the press on an adventure while something points pieces out, and points out none once that stops', () => {
    const [hero] = pieces;
    expect(pointing.followsPress()).toBe(false);

    const unfollow = pointing.follow();
    expect(pointing.followsPress()).toBe(false);
    wardens.current = {} as MoveWarden;
    expect(pointing.followsPress()).toBe(true);
    pointing.point(hero);

    unfollow();
    expect([pointing.followsPress(), pointing.piece()]).toEqual([false, null]);
  });

  it('has the edge of the piece pointed out glow in its colour, in place of an edge of its own', () => {
    expect(pointedLookOf('')).toBe(`glow:${POINTED_PIECE_COLOUR}`);
    expect(pointedLookOf('color:sepia glow:red')).toBe(`color:sepia glow:${POINTED_PIECE_COLOUR}`);
  });
});
