import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { RideService } from '@axe/application/tabletop/ride.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { Card } from '@axe/domain/card/card';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameCharacterMenuService } from '@axe/features/character/game-character/game-character-menu.service';
import type { GameCharacterMenuHost } from '@axe/features/character/game-character/game-character-menu-opener.service';
import { PieceSelectionGroupsService } from '@axe/features/character/game-character/piece-selection-groups.service';
import { beMyself } from '@axe/testing/peer-context-stub';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('PieceSelectionGroupsService', () => {
  const originalCursor = PeerCursor.myCursor;
  const made: { destroy(): void }[] = [];
  let service: PieceSelectionGroupsService;
  let keptToOwnPieces = false;

  /** Seats the spec as a player the room keeps to their own pieces. */
  function beKeptPlayer(): void {
    made.push(sitAsPlayerInRoom('p1'));
    keepPlayersToOwnPieces(true);
    keptToOwnPieces = true;
  }

  function beMaster(): void {
    beMyself('gm');
    PeerCursor.myCursor = {
      role: PeerRole.GameMaster,
      isGameMaster: true,
      userId: 'gm',
      identifier: 'seat',
      name: 'GM',
    } as PeerCursor;
  }

  function foe(name: string, owner = ''): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.setLocation('table');
    piece.owner = owner;
    piece.disclosureMode = 'gm';
    made.push(piece);
    return piece;
  }

  const named = (actions: readonly ContextMenuAction[] | undefined) => (actions ?? []).map((action) => action.name);

  function groupOf(objects: unknown[], name: string): ContextMenuAction[] {
    return (
      service.groupsFor(objects as never, objects[0] as never).find((group) => group.name === name)?.subActions ?? []
    );
  }

  function entryOf(actions: readonly ContextMenuAction[], name: string): ContextMenuAction {
    return actions.find((action) => action.name === name)!;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(PieceSelectionGroupsService);
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    beMaster();
  });

  afterEach(() => {
    if (keptToOwnPieces) keepPlayersToOwnPieces(false);
    keptToOwnPieces = false;
    for (const object of made.splice(0)) object.destroy();
    PeerCursor.myCursor = originalCursor;
    vi.restoreAllMocks();
  });

  it('shows the game master three foes kept for the game master to everyone at once', () => {
    const foes = [foe('ゴブリンA'), foe('ゴブリンB'), foe('ゴブリンC')];
    const disclosure = groupOf(foes, '公開とオーナー');

    entryOf(entryOf(disclosure, '公開範囲').subActions!, '☐ 全員').action!();

    expect(foes.map((piece) => piece.disclosureMode)).toEqual(['all', 'all', 'all']);
    expect(named(entryOf(groupOf(foes, '公開とオーナー'), '公開範囲').subActions)[0]).toBe('☑ 全員');
  });

  it('hides the names of every piece where some are hidden, and shows them all again on the next press', () => {
    const foes = [foe('ゴブリンA'), foe('ゴブリンB')];
    foes[0].hideName = true;
    const hideName = () => groupOf(foes, '表示と扱い').find((action) => action.name?.endsWith('名前を隠す'))!;

    expect(hideName().name).toBe('■ 名前を隠す');
    hideName().action!();
    expect(foes.map((piece) => piece.hideName)).toEqual([true, true]);
    expect(hideName().name).toBe('☑ 名前を隠す');
    hideName().action!();

    expect(foes.map((piece) => piece.hideName)).toEqual([false, false]);
    expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.sweep);
  });

  it('offers cards and dice who sees them and who owns them alone', () => {
    const card = Card.create('剣の2', 'front', 'back');
    const die = DiceSymbol.create('d6', DiceType.D6, 1);
    made.push(card, die);

    expect(named(service.groupsFor([card, die], card))).toEqual(['公開とオーナー']);
  });

  it('offers a player the settings of their own piece alone, leaving one of the game master as it is', () => {
    beKeptPlayer();
    const mine = foe('自分の駒', 'p1');
    const masters = foe('GMの駒', 'gm');

    groupOf([mine, masters], '表示と扱い').find((action) => action.name === '☐ バフを隠す')!.action!();
    entryOf(entryOf(groupOf([mine, masters], '公開とオーナー'), '公開範囲').subActions!, '☐ 全員').action!();

    expect([mine.hideBuff, mine.disclosureMode]).toEqual([true, 'all']);
    expect([masters.hideBuff, masters.disclosureMode]).toEqual([false, 'gm']);
  });

  it('offers no group of a piece where the selection holds none the seat may handle', () => {
    beKeptPlayer();

    const kept = foe('GMの駒', 'gm');
    expect(named(service.groupsFor([kept], kept))).toEqual([]);
  });

  it('words the display and handling entries for a selection as the menu of one piece words them', () => {
    const piece = foe('勇者');
    const tabletop = TestBed.inject(TabletopService);
    Object.defineProperty(tabletop, 'mode2d', { value: signal(false), configurable: true });
    Object.defineProperty(tabletop, 'display', {
      value: signal({ ...tabletop.display(), tabletopMenuStyle: 'standard' }),
      configurable: true,
    });
    const menus = TestBed.inject(ContextMenuService);
    const open = vi.spyOn(menus, 'open').mockImplementation(() => undefined);
    const host = {
      buffViewMode: () => 'icon',
      setBuffViewMode: vi.fn(),
      bounds: () => new DOMRect(100, 50, 40, 20),
      clearanceRadius: () => 33,
    } as GameCharacterMenuHost;
    TestBed.inject(GameCharacterMenuService).open(piece, host, { x: 0, y: 0, z: 0 });
    const opened = open.mock.calls[0][1];

    const alone = named(entryOf(opened, '表示と扱い').subActions);
    const together = named(groupOf([piece], '表示と扱い'));

    expect(together).toEqual(alone);
  });

  it('lays every piece that may fall over down without a sound, passing over one that may not just now', () => {
    const ride = TestBed.inject(RideService);
    const free = foe('戦士');
    const held = foe('盗賊');
    const menuOf = ride.menuOf.bind(ride);
    vi.spyOn(ride, 'menuOf').mockImplementation((piece) => {
      const model = menuOf(piece);
      return piece === held ? { ...model, prone: { ...model.prone, refusal: 'ownTurn' as never } } : model;
    });
    const setProne = vi.spyOn(ride, 'setProne');

    entryOf(groupOf([free, held], 'コマの状態'), '☐ 転んでいる').action!();

    expect(setProne.mock.calls).toEqual([[free, true]]);
    expect(SoundEffect.play).not.toHaveBeenCalled();
  });

  it('offers falling over greyed while no piece among the selection may fall over just now', () => {
    const ride = TestBed.inject(RideService);
    const held = foe('盗賊');
    const menuOf = ride.menuOf.bind(ride);
    vi.spyOn(ride, 'menuOf').mockImplementation((piece) => {
      const model = menuOf(piece);
      return { ...model, prone: { ...model.prone, refusal: 'ownTurn' as never } };
    });

    expect(entryOf(groupOf([held], 'コマの状態'), '☐ 転んでいる').enabled).toBe(false);
  });

  it('offers a guest neither the state of a piece nor its handling', () => {
    const piece = foe('勇者');
    PeerCursor.myCursor = { role: PeerRole.Guest, userId: 'guest', identifier: 'seat' } as PeerCursor;

    expect(named(service.groupsFor([piece], piece))).toEqual([]);
  });

  it('shows a die kept to a seat through the dice service where its owner is cleared, as its own menu does', () => {
    const die = DiceSymbol.create('d6', DiceType.D6, 1);
    die.owner = 'p2';
    made.push(die);
    const reveal = vi.spyOn(TestBed.inject(DiceRollService), 'reveal').mockResolvedValue(undefined as never);

    entryOf(entryOf(groupOf([die], '公開とオーナー'), 'オーナー').subActions!, '☐ なし').action!();

    expect(reveal).toHaveBeenCalledWith(die);
    expect(die.owner).toBe('p2');
  });

  describe('making the others chosen parts of the piece clicked', () => {
    it('makes those of them parts that may be, wherever they stand, and clears the choice', () => {
      const [head, body, arm, horse, rider] = ['頭', '竜', '腕', '馬', '騎士'].map((name) => foe(name));
      head.location.x = 700;
      horse.mountable = '1';
      rider.ridingOn = horse.identifier;
      const selection = TestBed.inject(SelectionSignalService);
      const chosen = [head, body, arm, horse];
      for (const piece of chosen) selection.addSelection(piece.identifier, piece.aliasName);

      const lead = service.groupsFor(chosen, body)[0];
      expect(lead.name).toBe('選んだ2体を竜の部位にする');
      lead.action!();

      expect(body.partsAlong()).toEqual([head, arm]);
      expect(selection.selectionSize()).toBe(0);
    });

    it('is offered where none of the others may be one no more than for a card clicked', () => {
      const [horse, rider] = [foe('馬'), foe('騎士')];
      horse.mountable = '1';
      rider.ridingOn = horse.identifier;
      const card = Card.create('切り札', 'front.webp', 'back.webp');
      made.push(card);

      for (const [objects, clicked] of [
        [[horse, rider], horse],
        [[card, horse], card],
      ] as const) {
        expect(named(service.groupsFor(objects, clicked)).some((name) => name.includes('部位にする'))).toBe(false);
      }
    });
  });
});
