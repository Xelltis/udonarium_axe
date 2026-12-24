import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { giveBackPiece, readBrought, takeDownPiece } from '@axe/domain/adventure/brought';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { GameCharacter } from '@axe/domain/character/game-character';
import { savedAttributes } from '@axe/testing/saved-attributes';
import { afterEach, describe, expect, it } from 'vitest';

describe('the pieces somebody brings of their own, as they were before', () => {
  const store = ObjectStore.instance;

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function guest(): GameCharacter {
    const piece = GameCharacter.create('勇者', 1, '');
    piece.location = { name: 'table', x: 150, y: 250 };
    piece.posZ = 30;
    piece.partyIdentifier = 'blue';
    piece.visionRange = 4;
    piece.lightEnabled = false;
    return piece;
  }

  function takeAlong(piece: GameCharacter): void {
    piece.location = { name: 'table', x: 900, y: 900 };
    piece.posZ = 0;
    piece.partyIdentifier = 'heroes';
    piece.rulesKey = '5.2.1/@own';
    piece.visionRange = 12;
    piece.lightEnabled = true;
  }

  const standsAs = ({ location, posZ, partyIdentifier, rulesKey, visionRange, lightEnabled }: GameCharacter) => ({
    at: [location.name, location.x, location.y, posZ],
    partyIdentifier,
    rulesKey,
    visionRange,
    lightEnabled,
  });

  it('stand again as they did, out of a room that was saved and loaded on the way', () => {
    const piece = guest();
    const before = standsAs(piece);
    const run = new DungeonRun('run');
    run.brought = JSON.stringify([takeDownPiece(piece, 'guest')]);
    run.initialize();
    takeAlong(piece);
    expect(standsAs(piece)).not.toEqual(before);

    const written = run.toXml();
    run.destroy();
    const [back] = readBrought((ObjectSerializer.instance.parseXml(written) as DungeonRun).brought);
    expect(back.mark).toBe('guest');
    giveBackPiece(piece, back);
    expect(standsAs(piece)).toEqual(before);
  });

  it('are no mounts any more that were none, and ride again whom they did', () => {
    const [horse, rider] = [guest(), guest()];
    const mount = guest();
    rider.ridingOn = mount.identifier;
    rider.rideSeat = 'cargo';
    const taken = [horse, rider].map((piece) => takeDownPiece(piece, piece.identifier));
    horse.mountable = '1';
    rider.ridingOn = horse.identifier;
    rider.rideSeat = '';
    [horse, rider].forEach((piece, nth) => giveBackPiece(piece, readBrought(JSON.stringify(taken))[nth]));
    expect(horse.mountable).toBe('');
    expect([rider.ridingOn, rider.rideSeat]).toEqual([mount.identifier, 'cargo']);
  });

  it('keep as they are what was taken down as something else than it is, or not at all', () => {
    const piece = guest();
    const now = standsAs(piece);
    const raw = [{ mark: 'guest', place: 'table', x: 5, y: 'far', was: { visionRange: '9', partyIdentifier: 3 } }];
    giveBackPiece(piece, readBrought(JSON.stringify(raw))[0]);
    expect(standsAs(piece)).toEqual({ ...now, at: ['table', 5, 0, 0] });
  });

  it('are none where nothing that can be read was taken down', () => {
    const halves = [null, 7, { place: 'table' }, { mark: 'a' }, { mark: 'a', place: '' }];
    for (const raw of [undefined, null, '', 'nonsense', '{}', '3', JSON.stringify(halves)]) {
      expect(readBrought(raw)).toEqual([]);
    }
    expect(readBrought('[{"mark":"a","place":"table","was":3}]')).toEqual([
      { mark: 'a', place: 'table', x: 0, y: 0, z: 0, was: {} },
    ]);

    const older = new DungeonRun('older');
    older.parseAttributes(savedAttributes({ brought: '' }));
    expect([older.brought, new DungeonRun('oldest').brought]).toEqual(['', '']);
  });
});
