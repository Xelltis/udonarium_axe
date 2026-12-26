import type { MoveWarden } from '@axe/application/tabletop/move-warden.service';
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
  const ride = { afterPutDown: vi.fn(), offerStoodOn: vi.fn() };
  const follower = {} as GameCharacter;
  const putDown = vi.fn();
  const told: string[] = [];
  const refusals = { isStrict: () => false, ofSeat: () => null as string | null, ofRules: () => null };
  const show = vi.fn();
  const cancel = vi.fn();
  const warden = {
    current: null as MoveWarden | null,
  };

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
      triggers: { pickedUp: vi.fn(), putDown },
      warden,
      links: { carryBoundAll: vi.fn() },
      multiMovable: { carriedFollowersFor: () => [follower] },
      refusals,
      character: () => piece,
      locked: () => false,
      snackbar: { show },
      movable: () => ({ cancel, commitPosition: () => undefined }),
    } as unknown as PieceCarrySources);
  });

  afterEach(() => {
    piece.destroy();
    warden.current = null;
    told.length = 0;
  });

  it('has whoever has a say in how pieces get about put them where they may stand, before the ground goes off', () => {
    warden.current = {
      lifted: ({ name }) => told.push(`lifted ${name}`),
      setDown: (pieces) => told.push(`set down ${pieces.length}`),
      released: () => told.push('released'),
      walk: () => null,
      saysHowFar: () => false,
      footingAt: () => null,
    };
    putDown.mockImplementation(() => told.push('ground'));

    carry.pickUp();
    carry.putDown();
    carry.letGo();

    expect(told).toEqual(['lifted piece', 'set down 2', 'ground', 'released']);
  });

  it('tells them the hand has let go of a piece it never carried anywhere', () => {
    const released = vi.fn();
    warden.current = {
      lifted: vi.fn(),
      setDown: vi.fn(),
      released,
      walk: () => null,
      saysHowFar: () => false,
      footingAt: () => null,
    };
    carry.letGo();
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('draws a way and shows how far a piece may go for one on the map', () => {
    carry.grab(press);
    carry.pickUp();

    expect(movePlan.begin).toHaveBeenCalledWith(piece);
    expect(moveRange.show).toHaveBeenCalledWith(piece);
  });

  it('says why a piece that may not set out stays where it is, and carries one with nothing to keep it freely', async () => {
    movePlan.begin.mockReturnValue(false);
    carry.grab(press);
    await Promise.resolve();
    expect([show.mock.calls.length, cancel.mock.calls.length]).toEqual([0, 0]);

    vi.spyOn(refusals, 'ofSeat').mockReturnValue('乗っています');
    carry.grab(press);
    await Promise.resolve();
    expect(show).toHaveBeenCalledWith('乗っています');
    expect(cancel).toHaveBeenCalledTimes(1);
    movePlan.begin.mockReturnValue(true);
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
    expect(ride.offerStoodOn).toHaveBeenCalledTimes(1);

    castPlaces.settle.mockImplementationOnce(() => (piece.location = { ...piece.location, bench: 'bench' }));
    carry.putDown();
    carry.letGo();
    expect(zones.offerFight).toHaveBeenCalledTimes(1);
    expect(ride.offerStoodOn).toHaveBeenCalledTimes(1);
  });
});
