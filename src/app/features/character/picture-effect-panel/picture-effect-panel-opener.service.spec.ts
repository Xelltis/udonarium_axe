import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { PictureEffectPanelComponent } from '@axe/features/character/picture-effect-panel/picture-effect-panel.component';
import { PictureEffectPanelOpenerService } from '@axe/features/character/picture-effect-panel/picture-effect-panel-opener.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

type OpenLazy = PanelService['openLazy'];

describe('PictureEffectPanelOpenerService', () => {
  let piece: GameCharacter;
  let openLazy: ReturnType<typeof vi.fn<OpenLazy>>;

  beforeEach(() => {
    PeerCursor.createMyCursor().role = PeerRole.Player;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    openLazy = vi.fn<OpenLazy>();
    vi.spyOn(TestBed.inject(PanelService), 'openLazy').mockImplementation(openLazy);
    piece = GameCharacter.create('見張り', 1, '');
  });

  afterEach(() => {
    for (const one of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) one.destroy();
    ObjectStore.instance.clearDeleteHistory();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  const opener = () => TestBed.inject(PictureEffectPanelOpenerService);

  it('opens a panel about the piece, one at a time for each piece, which works on the piece once it arrives', async () => {
    opener().open(piece);

    expect(openLazy).toHaveBeenCalledOnce();
    const [fetch, option, setup] = openLazy.mock.calls[0];
    expect(option).toMatchObject({ about: piece, single: `picture-effects:${piece.identifier}` });
    expect(await fetch()).toBe(PictureEffectPanelComponent);
    const panel = { pieceIdentifier: signal('') };
    setup?.(panel);
    expect(panel.pieceIdentifier()).toBe(piece.identifier);
  });

  it('names the piece in its title as the reader may be told it', () => {
    opener().open(piece);
    piece.hideName = true;
    opener().open(piece);

    expect(openLazy.mock.calls.map(([, option]) => (option as PanelOption).title)).toEqual([
      '画像効果 - 見張り',
      '画像効果 - ？？？',
    ]);
  });

  it('opens beside the panel it is opened from, where it is given one', () => {
    const from = { openLazy: vi.fn<OpenLazy>() };

    opener().open(piece, from as unknown as PanelService);

    expect(from.openLazy).toHaveBeenCalledOnce();
    expect(openLazy).not.toHaveBeenCalled();
  });

  it('opens nothing for a seat that may not change the piece’s effects, nor for a part', () => {
    const body = GameCharacter.create('竜', 1, '');
    const part = GameCharacter.create('頭', 1, '');
    part.ridingOn = body.identifier;
    part.rideSeat = 'part';

    opener().open(part);
    PeerCursor.myCursor.role = PeerRole.Guest;
    opener().open(piece);

    expect(openLazy).not.toHaveBeenCalled();
  });
});
