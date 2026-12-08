import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { setPeerContextProvider } from '@axe/core/network/peer-context-source';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('DoorService', () => {
  let doors: DoorService;
  let table: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    doors = TestBed.inject(DoorService);
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function doorAt(col: number, row: number, pictured = true): Terrain {
    const door = Terrain.create('扉', 1, 1, 2, pictured ? 'wall.png' : '', pictured ? 'floor.png' : '');
    door.doorStyle = DoorStyle.SWING;
    door.location = { name: 'table', x: col * 50, y: row * 50 };
    table.appendChild(door);
    return door;
  }

  it('opens and shuts a door a player is shown, with the sound of it', () => {
    PeerCursor.createMyCursor().role = PeerRole.Player;
    const door = doorAt(2, 2);

    expect(doors.toggle(door)).toBe(true);
    expect(door.isDoorOpen).toBe(true);
    expect(SoundEffect.play).toHaveBeenLastCalledWith(PresetSound.unlock);

    expect(doors.setOpen(door, false)).toBe(true);
    expect(door.isDoorOpen).toBe(false);
    expect(SoundEffect.play).toHaveBeenLastCalledWith(PresetSound.lock);
  });

  it('leaves alone, without a sound, a door of glass a player is not shown, and opens it for the master', () => {
    PeerCursor.createMyCursor().role = PeerRole.Player;
    const glass = doorAt(2, 2, false);

    expect(doors.mayWork(glass)).toBe(false);
    expect(doors.toggle(glass)).toBe(false);
    expect(glass.isDoorOpen).toBe(false);
    expect(SoundEffect.play).not.toHaveBeenCalled();

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(doors.toggle(glass)).toBe(true);
    expect(glass.isDoorOpen).toBe(true);
  });

  it('opens no block this seat is not shown, whatever keeps it from the seat', () => {
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    const door = doorAt(2, 2);
    vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(false);

    expect(doors.toggle(door)).toBe(false);
    expect(door.isDoorOpen).toBe(false);
  });

  it('keeps a locked door shut against every hand, the master’s too, until it is unlocked', () => {
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    const door = doorAt(2, 2);
    door.isDoorLocked = true;

    expect(doors.refusalOf(door)).toBe('locked');
    expect(doors.mayWork(door)).toBe(false);
    expect(doors.reaches(door)).toBe(true);
    expect(doors.toggle(door)).toBe(false);
    expect(doors.setOpen(door, true)).toBe(false);
    expect(door.isDoorOpen).toBe(false);
    expect(SoundEffect.play).not.toHaveBeenCalled();

    PeerCursor.myCursor.role = PeerRole.Player;
    expect(doors.toggle(door)).toBe(false);
    expect(door.isDoorOpen).toBe(false);

    door.isDoorLocked = false;
    expect(doors.refusalOf(door)).toBeNull();
    expect(doors.toggle(door)).toBe(true);
    expect(door.isDoorOpen).toBe(true);
  });

  it('keeps an open door that is locked open, shutting it no more than it opens it', () => {
    PeerCursor.createMyCursor().role = PeerRole.Player;
    const door = doorAt(2, 2);
    door.isDoorOpen = true;
    door.isDoorLocked = true;

    expect(doors.toggle(door)).toBe(false);
    expect(door.isDoorOpen).toBe(true);
  });

  it('tells a hand of the lock only on a door it reaches, never on one it is not shown', () => {
    PeerCursor.createMyCursor().role = PeerRole.Player;
    const glass = doorAt(2, 2, false);
    glass.isDoorLocked = true;

    expect(doors.refusalOf(glass)).toBe('unreachable');
    expect(doors.reaches(glass)).toBe(false);

    PeerCursor.myCursor.role = PeerRole.Guest;
    const door = doorAt(3, 3);
    door.isDoorLocked = true;
    expect(doors.refusalOf(door)).toBe('unreachable');
  });

  it('has no lock on a block that is no door, and finds the one it held when it is a door again', () => {
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    const door = doorAt(2, 2);
    door.isDoorLocked = true;

    door.setDoor(DoorStyle.NONE);
    expect(door.isDoorLocked).toBe(false);
    expect(doors.refusalOf(door)).toBe('unreachable');
    expect(doors.mayLock(door)).toBe(false);
    expect(doors.setLocked(door, false)).toBe(false);

    door.setDoor(DoorStyle.SLIDE);
    expect(doors.refusalOf(door)).toBe('locked');
  });

  it('tells the master locking a door how many in the room run a version a lock does not hold on', () => {
    setPeerContextProvider({
      peerContext: { userId: 'door-spec' } as IPeerContext,
      peerContexts: [],
      peerIds: ['older'],
      peerId: 'mine',
    });
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    const older = new PeerCursor('door-spec-older');
    older.initialize();
    older.peerId = 'older';
    const snackbar = TestBed.inject(SnackbarService);
    const door = doorAt(2, 2);
    vi.spyOn(SoundEffect, 'playLocal').mockImplementation(() => undefined);

    doors.setLocked(door, false);
    expect(snackbar.current()).toBeNull();
    doors.setLocked(door, true);
    expect(snackbar.current()?.message).toContain('1');

    snackbar.dismiss();
    older.doorLockProtocol = '1';
    TestBed.inject(ObjectChangeService).notifyChanged(older.identifier);
    doors.setLocked(door, true);
    expect(snackbar.current()).toBeNull();
  });

  it('locks and unlocks a door for the master alone, the key heard by the master alone', () => {
    const playedHere = vi.spyOn(SoundEffect, 'playLocal').mockImplementation(() => undefined);
    PeerCursor.createMyCursor().role = PeerRole.Player;
    const door = doorAt(2, 2);

    expect(doors.mayLock(door)).toBe(false);
    expect(doors.setLocked(door, true)).toBe(false);
    expect(door.isDoorLocked).toBe(false);

    PeerCursor.myCursor.role = PeerRole.GameMaster;
    expect(doors.mayLock(door)).toBe(true);
    expect(doors.setLocked(door, true)).toBe(true);
    expect(door.isDoorLocked).toBe(true);
    expect(playedHere).toHaveBeenLastCalledWith(PresetSound.lock);

    expect(doors.setLocked(door, false)).toBe(true);
    expect(door.isDoorLocked).toBe(false);
    expect(playedHere).toHaveBeenLastCalledWith(PresetSound.unlock);
    expect(SoundEffect.play).not.toHaveBeenCalled();
  });

  describe('worked by a mechanism', () => {
    it('opens, shuts and turns a locked door, with the sound a hand makes, and leaves it locked', () => {
      PeerCursor.createMyCursor().role = PeerRole.Player;
      const door = doorAt(2, 2);
      door.isDoorLocked = true;

      expect(doors.setOpenByMechanism(door, true)).toBe(true);
      expect(door.isDoorOpen).toBe(true);
      expect(SoundEffect.play).toHaveBeenLastCalledWith(PresetSound.unlock);

      expect(doors.setOpenByMechanism(door, false)).toBe(true);
      expect(door.isDoorOpen).toBe(false);
      expect(SoundEffect.play).toHaveBeenLastCalledWith(PresetSound.lock);

      expect(doors.toggleByMechanism(door)).toBe(true);
      expect(door.isDoorOpen).toBe(true);
      expect(door.isDoorLocked).toBe(true);
      expect(doors.refusalOf(door)).toBe('locked');
    });

    it('works a door whoever sets it going, shown it or not, a guest included', () => {
      PeerCursor.createMyCursor().role = PeerRole.Guest;
      const glass = doorAt(2, 2, false);
      const fogged = doorAt(4, 4);
      vi.spyOn(TestBed.inject(TablePiecesService), 'isBlockShown').mockReturnValue(false);

      expect(doors.toggleByMechanism(glass)).toBe(true);
      expect(doors.setOpenByMechanism(fogged, true)).toBe(true);
      expect([glass.isDoorOpen, fogged.isDoorOpen]).toEqual([true, true]);
    });

    it('leaves a block that is no door, and a door already standing as asked, as they are and silent', () => {
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
      const wall = doorAt(2, 2);
      wall.setDoor(DoorStyle.NONE);
      const open = doorAt(3, 3);
      open.isDoorOpen = true;

      expect(doors.toggleByMechanism(wall)).toBe(false);
      expect(doors.setOpenByMechanism(wall, true)).toBe(false);
      expect(wall.isDoorOpen).toBe(false);
      expect(doors.setOpenByMechanism(open, true)).toBe(false);
      expect(open.isDoorOpen).toBe(true);
      expect(SoundEffect.play).not.toHaveBeenCalled();
    });

    it('leaves the hand held by the lock after a mechanism has moved the door', () => {
      PeerCursor.createMyCursor().role = PeerRole.GameMaster;
      const door = doorAt(2, 2);
      door.isDoorLocked = true;
      doors.setOpenByMechanism(door, true);

      expect(doors.toggle(door)).toBe(false);
      expect(doors.setOpen(door, false)).toBe(false);
      expect(door.isDoorOpen).toBe(true);
    });
  });

  it('opens nothing for a guest, nor a block that is no door', () => {
    PeerCursor.createMyCursor().role = PeerRole.Guest;
    const door = doorAt(2, 2);
    expect(doors.toggle(door)).toBe(false);

    PeerCursor.myCursor.role = PeerRole.Player;
    door.setDoor(DoorStyle.NONE);
    expect(doors.toggle(door)).toBe(false);
    expect(door.isDoorOpen).toBe(false);
    expect(SoundEffect.play).not.toHaveBeenCalled();
  });
});
