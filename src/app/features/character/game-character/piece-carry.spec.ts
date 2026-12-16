import { GameCharacter } from '@axe/domain/character/game-character';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { PieceCarry, type PieceCarrySources } from '@axe/features/character/game-character/piece-carry';

describe('PieceCarry', () => {
  let piece: GameCharacter;
  let carry: PieceCarry;
  const movePlan = { begin: vi.fn(() => true) };
  const moveRange = { show: vi.fn(), hide: vi.fn() };
  const castPlaces = { settle: vi.fn() };
  const zones = { offerFight: vi.fn() };
  const ride = { afterPutDown: vi.fn(), offerRide: vi.fn() };
  const follower = {} as GameCharacter;

  const press = { altKey: false, shiftKey: true } as PointerEvent;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    piece = GameCharacter.create('piece', 1, '');
    carry = new PieceCarry({
      movePlan,
      moveRange,
      castPlaces,
      zones,
      ride,
      triggers: { pickedUp: vi.fn(), putDown: vi.fn() },
      links: { carryBoundAll: vi.fn() },
      multiMovable: { carriedFollowersFor: () => [follower] },
      store: { get: () => null },
      character: () => piece,
      locked: () => false,
      movable: () => undefined,
    } as unknown as PieceCarrySources);
  });

  afterEach(() => piece.destroy());

  it('draws a way and shows how far a piece may go for one on the map', () => {
    carry.grab(press);
    carry.pickUp();

    expect(movePlan.begin).toHaveBeenCalledWith(piece);
    expect(moveRange.show).toHaveBeenCalledWith(piece);
  });

  it('carries a piece waiting on a bench freely, no way drawn and no reach shown', () => {
    piece.location = { ...piece.location, bench: 'bench' };

    carry.grab(press);
    carry.pickUp();

    expect(movePlan.begin).not.toHaveBeenCalled();
    expect(moveRange.show).not.toHaveBeenCalled();
  });

  it('settles a piece put down and those moved with it, and offers it no fight or mount on a bench', () => {
    carry.putDown();
    carry.letGo();
    expect(castPlaces.settle).toHaveBeenLastCalledWith([piece, follower]);
    expect(zones.offerFight).toHaveBeenCalledTimes(1);
    expect(ride.offerRide).toHaveBeenCalledTimes(1);

    castPlaces.settle.mockImplementationOnce(() => (piece.location = { ...piece.location, bench: 'bench' }));
    carry.putDown();
    carry.letGo();
    expect(zones.offerFight).toHaveBeenCalledTimes(1);
    expect(ride.offerRide).toHaveBeenCalledTimes(1);
  });
});
