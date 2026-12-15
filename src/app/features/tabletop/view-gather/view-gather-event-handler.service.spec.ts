import { TestBed } from '@angular/core/testing';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { TurnFocusPreferenceService } from '@axe/application/ui/turn-focus-preference.service';
import { localDispatch } from '@axe/core/network/network-messaging';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { ViewGatherEventHandlerService } from '@axe/features/tabletop/view-gather/view-gather-event-handler.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('ViewGatherEventHandlerService', () => {
  let focused: MockInstance<TableFocusService['focusOn']>;
  let flashed: MockInstance<SelectionSignalService['highlightObject']>;
  let pieces: GameCharacter[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    localStorage.removeItem('ui-view-gather');
    const roles: Record<string, PeerRole> = { 'gm-peer': PeerRole.GameMaster, 'player-peer': PeerRole.Player };
    vi.spyOn(PeerCursor, 'findByPeerId').mockImplementation((peerId) =>
      roles[peerId] ? ({ role: roles[peerId] } as PeerCursor) : null
    );
    focused = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);
    flashed = vi.spyOn(TestBed.inject(SelectionSignalService), 'highlightObject');
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockReturnValue(true);
    TestBed.inject(ViewGatherEventHandlerService);
    pieces = [];
  });

  afterEach(() => {
    for (const piece of pieces) piece.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
    PeerCursor.myCursor = null!;
    localStorage.removeItem('ui-view-gather');
    vi.restoreAllMocks();
  });

  function pieceOnTable(): GameCharacter {
    const piece = GameCharacter.create('コマ', 1, '');
    piece.setLocation('table');
    pieces.push(piece);
    return piece;
  }

  function call(piece: GameCharacter, from = 'gm-peer'): void {
    localDispatch('GATHER_VIEWS', { identifier: piece.identifier }, from);
  }

  it('brings the view to the piece the game master calls every view to, and makes it flash, each time it is called', () => {
    const piece = pieceOnTable();

    call(piece);
    call(piece);

    expect(focused.mock.calls).toEqual([[piece], [piece]]);
    expect(flashed.mock.calls).toEqual([[piece.identifier], [piece.identifier]]);
  });

  it('goes for the game master who called it as well, as the call comes back to the screen it left', () => {
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    const piece = pieceOnTable();

    call(piece, 'me-peer');

    expect(focused).toHaveBeenCalledExactlyOnceWith(piece);
  });

  it('neither goes to nor flashes a piece this reader cannot see, nor one off the table', () => {
    const hidden = pieceOnTable();
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((piece) => piece !== hidden);
    const away = pieceOnTable();
    away.setLocation('common');

    call(hidden);
    call(away);

    expect(focused).not.toHaveBeenCalled();
    expect(flashed).not.toHaveBeenCalled();
  });

  it('does nothing where the reader has said their view stays where it is', () => {
    TestBed.inject(TurnFocusPreferenceService).setFollowsGathering(false);

    call(pieceOnTable());

    expect(focused).not.toHaveBeenCalled();
    expect(flashed).not.toHaveBeenCalled();
  });

  it('does not follow a call from a seat that is not the game master’s, nor from a peer nobody knows', () => {
    const piece = pieceOnTable();

    call(piece, 'player-peer');
    call(piece, 'nobody-peer');
    call(piece, 'me-peer');

    expect(focused).not.toHaveBeenCalled();
    expect(flashed).not.toHaveBeenCalled();
  });

  it('leaves the view alone while the reader is in the middle of something on the table', () => {
    vi.spyOn(TestBed.inject(HeldPieceService), 'held').mockReturnValue({} as never);

    call(pieceOnTable());

    expect(focused).not.toHaveBeenCalled();
    expect(flashed).not.toHaveBeenCalled();
  });

  describe('a switch bringing every view somewhere', () => {
    let glided: MockInstance<SelectionSignalService['focusToCoordinate']>;
    let viewed: GameTable;

    beforeEach(() => {
      glided = vi.spyOn(TestBed.inject(SelectionSignalService), 'focusToCoordinate');
      viewed = new GameTable();
      viewed.initialize();
      TableSelecter.instance.viewTableIdentifier = viewed.identifier;
    });

    afterEach(() => viewed.destroy());

    function bring(event: unknown, from = 'player-peer'): void {
      localDispatch('FOCUS_VIEWS', event, from);
    }

    it('goes to a piece and makes it flash, or to a point on the table in view, whoever pressed it', () => {
      const piece = pieceOnTable();

      bring({ piece: piece.identifier });
      bring({ table: viewed.identifier, x: 125, y: 75, z: 50 }, 'nobody-peer');

      expect(focused).toHaveBeenCalledExactlyOnceWith(piece);
      expect(flashed).toHaveBeenCalledExactlyOnceWith(piece.identifier);
      expect(glided).toHaveBeenCalledExactlyOnceWith(125, 75, 50);
    });

    it('goes to no point on another table than the one in view, nor to a piece the reader cannot see', () => {
      const hidden = pieceOnTable();
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockReturnValue(false);

      bring({ piece: hidden.identifier });
      bring({ table: 'another-table', x: 125, y: 75, z: 0 });

      expect(focused).not.toHaveBeenCalled();
      expect(glided).not.toHaveBeenCalled();
    });

    it('stays where the reader has said their view stays', () => {
      TestBed.inject(TurnFocusPreferenceService).setFollowsGathering(false);

      bring({ piece: pieceOnTable().identifier });
      bring({ table: viewed.identifier, x: 125, y: 75, z: 0 });

      expect(focused).not.toHaveBeenCalled();
      expect(glided).not.toHaveBeenCalled();
    });

    it('stays while the reader is in the middle of something, looking out of a piece among it', () => {
      vi.spyOn(TestBed.inject(FirstPersonService), 'showing').mockReturnValue(true);

      bring({ piece: pieceOnTable().identifier });
      bring({ table: viewed.identifier, x: 125, y: 75, z: 0 });

      expect(focused).not.toHaveBeenCalled();
      expect(glided).not.toHaveBeenCalled();
    });
  });
});
