import { TestBed } from '@angular/core/testing';
import { CharacterMacroService } from '@axe/application/chat/character-macro.service';
import { CharacterDiceService } from '@axe/application/dice/character-dice.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { CutInService } from '@axe/application/media/cut-in.service';
import { BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { RangeShapeInvokeService } from '@axe/application/tabletop/range-shape-invoke.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { addPortraitFolder, putPortraitsIn, setFolderPiece } from '@axe/domain/character/portrait-folders';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { EffectField } from '@axe/domain/effect/effect-field';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft, HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { parseHotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import { HotbarPayload, PictureEffectAction, RangeSlotOptions } from '@axe/domain/hotbar/hotbar-payload';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';
import { hotbarSlotTag } from '@axe/domain/hotbar/hotbar-tag';
import { CutIn } from '@axe/domain/media/cut-in';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { RangeArea } from '@axe/domain/tabletop/range';
import { menuCommandOf } from '@axe/domain/ui/menu-command';
import { HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { keepPlayersToOwnPieces, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HotbarRunnerService', () => {
  let store: ObjectStore;
  let runner: HotbarRunnerService;
  let hotbar: Hotbar;
  let character: GameCharacter;

  function slotOf(kind: HotbarSlotKind, value: string, payload?: HotbarPayload): HotbarSlot {
    const draft: HotbarSlotDraft = emptyHotbarSlotDraft(kind);
    draft.value = value;
    if (payload) draft.payload = payload;
    return hotbar.put(0, 0, draft)!;
  }

  function rangePayload(patch: Partial<RangeSlotOptions> = {}): RangeSlotOptions {
    return {
      kind: 'range',
      dock: true,
      takesInCaster: false,
      name: '',
      length: 0,
      width: 0,
      borderColor: '',
      fillColor: '',
      opacity: 100,
      fillOutline: false,
      rotateSnap: true,
      shiftX: false,
      shiftY: false,
      solid: '',
      solidHeight: 3,
      solidReach: 6,
      pitch: 0,
      ...patch,
    };
  }

  const CELL = { page: 0, slotIndex: 0 };

  function run(slot: HotbarSlot, character: GameCharacter | null, cell = CELL) {
    return runner.run(slot, character, cell);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    store = ObjectStore.instance;
    Hotbar.ownerId = 'me';
    runner = TestBed.inject(HotbarRunnerService);

    character = GameCharacter.create('術者', 1, '');
    character.addExtendData();
    hotbar = new Hotbar('Hotbar_for_tests');
    hotbar.initialize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
  });

  describe('what needs a character', () => {
    it('does nothing at all without one', () => {
      for (const kind of ['chat', 'effect', 'range', 'diceDeploy', 'diceRoll', 'panel', 'focus'] as HotbarSlotKind[]) {
        expect(run(slotOf(kind, 'なにか'), null)).toEqual({ ok: false, reason: 'noCharacter' });
      }
    });

    it('sends a chat macro as the character', () => {
      const macro = TestBed.inject(CharacterMacroService);
      const send = vi.spyOn(macro, 'sendAsCharacter').mockResolvedValue(null);
      vi.spyOn(macro, 'currentTab').mockReturnValue({ plCanSpeak: true } as never);

      expect(run(slotOf('chat', '2d6+3 攻撃'), character)).toEqual({ ok: true });
      expect(send.mock.calls[0][0]).toBe(character);
      expect(send.mock.calls[0][1]).toBe('2d6+3 攻撃');
    });

    it('asks for no colour of a line but one written on the slot, the piece saying it in the one it speaks in', () => {
      const macro = TestBed.inject(CharacterMacroService);
      const send = vi.spyOn(macro, 'sendAsCharacter').mockResolvedValue(null);
      vi.spyOn(macro, 'currentTab').mockReturnValue({ plCanSpeak: true } as never);

      for (const colorIndex of [0, 2]) {
        run(slotOf('chat', '2d6', { kind: 'chat', tab: '', gameType: '', colorIndex }), character);
      }

      expect(send.mock.calls.map(([, , options]) => options?.colorIndex)).toEqual([undefined, 2]);
    });

    it('says so rather than speaking into nowhere', () => {
      vi.spyOn(TestBed.inject(CharacterMacroService), 'currentTab').mockReturnValue(null);

      expect(run(slotOf('chat', '2d6'), character)).toEqual({ ok: false, reason: 'noTab' });
    });

    it('speaks into no tab the reader’s role may not speak in, whoever set the slot up', () => {
      const macro = TestBed.inject(CharacterMacroService);
      const send = vi.spyOn(macro, 'sendAsCharacter').mockResolvedValue(null);
      vi.spyOn(macro, 'currentTab').mockReturnValue({ plCanSpeak: false } as never);
      PeerCursor.createMyCursor().role = PeerRole.Player;

      expect(
        run(slotOf('chat', '2d6', { kind: 'chat', tab: 'gm-only', gameType: '', colorIndex: 0 }), character)
      ).toEqual({ ok: false, reason: 'notAllowed' });
      expect(send).not.toHaveBeenCalled();
    });

    it('speaks as no piece the room keeps the reader from speaking as, and says so', () => {
      const macro = TestBed.inject(CharacterMacroService);
      const send = vi.spyOn(macro, 'sendAsCharacter').mockResolvedValue(null);
      vi.spyOn(macro, 'currentTab').mockReturnValue({ plCanSpeak: true } as never);
      sitAsPlayerInRoom('me');
      character.owner = 'someone';
      keepPlayersToOwnPieces(true);
      try {
        expect(run(slotOf('chat', '2d6'), character)).toEqual({ ok: false, reason: 'notAllowed' });
        expect(send).not.toHaveBeenCalled();

        character.owner = 'me';
        expect(run(slotOf('chat', '2d6'), character)).toEqual({ ok: true });
      } finally {
        keepPlayersToOwnPieces(false);
      }
    });

    it('calls for an effect by the name it was given', () => {
      const library = TestBed.inject(EffectLibraryService);
      const targeting = TestBed.inject(EffectTargetingService);
      const preset = { identifier: 'preset', name: '爆炎' };
      vi.spyOn(library, 'findByName').mockReturnValue(preset as never);
      const fire = vi.spyOn(targeting, 'castFrom').mockReturnValue({} as never);

      expect(run(slotOf('effect', '爆炎'), character)).toEqual({ ok: true });
      expect(fire).toHaveBeenCalledWith(preset, character);
    });

    it('says so when the effect it points at is gone', () => {
      vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(null);

      expect(run(slotOf('effect', '消えた効果'), character)).toEqual({ ok: false, reason: 'notFound' });
    });

    it('lays a range out on the character and docks it there', () => {
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      const following = vi.spyOn(range, 'following');
      const create = vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);

      expect(run(slotOf('range', 'LINE'), character)).toEqual({ ok: true });
      expect(create.mock.calls[0][1]).toBe('LINE');
      expect(range.followingCharacterIdentifier).toBe(character.identifier);
      expect(following).toHaveBeenCalled();
    });

    it('lays a range out by the corner the page lays things at for the piece, on the floor under one on a wall', () => {
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      const create = vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);
      vi.spyOn(TestBed.inject(PiecePlaceService), 'floorCornerOf').mockReturnValue({ x: 950, y: 975, z: 0 });

      run(slotOf('range', 'LINE'), character);

      expect(create.mock.calls[0][0]).toEqual({ x: 950, y: 975, z: 0 });
    });

    it('paints the range the way the slot asks for', () => {
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);
      const slot = slotOf(
        'range',
        'LINE',
        rangePayload({
          borderColor: '#112233',
          fillColor: '#445566',
          opacity: 40,
          fillOutline: true,
          rotateSnap: false,
          shiftX: true,
        })
      );

      expect(run(slot, character)).toEqual({ ok: true });

      expect(range.rangeColor).toBe('#112233');
      expect(range.gridColor).toBe('#445566');
      expect(range.opacity).toBeCloseTo(0.4);
      expect(range.fillOutLine).toBe(true);
      expect(range.subDivisionSnapPolygonal).toBe(false);
      expect(range.offSetX).toBe(true);
      expect(range.offSetY).toBe(false);
    });

    it('stands the range up the way the slot asks for', () => {
      const range = RangeArea.create('射程範囲', 3, 3, 100);
      range.type = 'CORN';
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);
      const slot = slotOf('range', 'CORN', rangePayload({ solid: 'cone', pitch: 25, solidHeight: 2, solidReach: 4 }));

      expect(run(slot, character)).toEqual({ ok: true });

      expect(range.solidKind).toBe('cone');
      expect(range.aimPitch).toBe(25);
      expect(range.columnHeight).toBe(2);
      expect(range.reachSquares).toBe(4);
    });

    it('lays a range shape of its own out when the slot carries one', () => {
      const spawn = vi
        .spyOn(TestBed.inject(RangeShapeInvokeService), 'spawnForCharacter')
        .mockReturnValue(RangeArea.createCustom('扇', '1', 'square', 100));
      const shape =
        '{"name":"扇","cellPattern":"1","gridType":"square","gridColor":"#fff","rangeColor":"#000","isRotatable":true}';

      expect(run(slotOf('range', shape), character)).toEqual({ ok: true });
      expect(spawn).toHaveBeenCalled();
    });

    it('takes the range back down when the same slot is pressed again', () => {
      const range = RangeArea.createCustom('扇', '1', 'square', 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);
      const slot = slotOf('range', 'LINE');

      expect(run(slot, character)).toEqual({ ok: true });
      expect(store.get(range.identifier)).toBe(range);

      expect(run(slot, character)).toEqual({ ok: true });
      expect(store.get(range.identifier)).toBeNull();
    });

    it('lays the range out under the name and the size the slot asks for', () => {
      const range = RangeArea.createCustom('扇', '1', 'square', 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);
      const slot = slotOf('range', 'LINE', rangePayload({ dock: false, name: '火線', length: 6, width: 2 }));

      expect(run(slot, character)).toEqual({ ok: true });

      expect(range.name).toBe('火線');
      expect(range.length).toBe(6);
      expect(range.width).toBe(2);
      expect(range.followingCharacterIdentifier).toBe('');
    });

    it('lays the range taking in the piece it follows where the slot asks for it, and passing it over otherwise', () => {
      const healing = RangeArea.create('回復', 3, 3, 100);
      const laid = vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(healing);
      expect(run(slotOf('range', 'CIRCLE', rangePayload({ takesInCaster: true })), character)).toEqual({ ok: true });
      expect(healing.takesInFollowed).toBe(true);
      expect(healing.followingCharacterIdentifier).toBe(character.identifier);
      healing.destroy();

      const attack = RangeArea.create('攻撃', 3, 3, 100);
      laid.mockReturnValue(attack);
      expect(run(slotOf('range', 'CIRCLE', rangePayload()), character)).toEqual({ ok: true });
      expect(attack.takesInFollowed).toBe(false);
    });

    it('lays a range that follows no piece passing over whatever it comes to follow, whatever the slot kept', () => {
      const free = RangeArea.create('自由', 3, 3, 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(free);

      expect(run(slotOf('range', 'CIRCLE', rangePayload({ dock: false, takesInCaster: true })), character)).toEqual({
        ok: true,
      });

      expect(free.followingCharacterIdentifier).toBe('');
      expect(free.takesInFollowed).toBe(false);
    });

    it('leaves the range at the size its shape comes with when the slot asks for none', () => {
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);

      expect(run(slotOf('range', 'LINE'), character)).toEqual({ ok: true });

      expect(range.name).toBe('射程範囲');
      expect(range.length).toBe(4);
      expect(range.width).toBe(1);
    });

    it('takes down a range it laid before, whoever is holding the note now', () => {
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      range.laidByHotbarSlot = hotbarSlotTag(Hotbar.ownerId, CELL, character.identifier);
      const create = vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea');

      expect(run(slotOf('range', 'LINE'), character)).toEqual({ ok: true });

      expect(store.get(range.identifier)).toBeNull();
      expect(create).not.toHaveBeenCalled();
    });

    it('leaves a range it laid that the master has put out of sight, and lays another', () => {
      const hidden = RangeArea.create('射程範囲', 1, 4, 100);
      hidden.laidByHotbarSlot = hotbarSlotTag(Hotbar.ownerId, CELL, character.identifier);
      hidden.setLocation(CONCEALED_LOCATION);
      const laid = RangeArea.create('射程範囲', 1, 4, 100);
      const create = vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(laid);

      expect(run(slotOf('range', 'LINE'), character)).toEqual({ ok: true });

      expect(store.get(hidden.identifier)).toBe(hidden);
      expect(create).toHaveBeenCalledOnce();
    });

    it('marks what it lays, so another window of the same reader knows it again', () => {
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);

      run(slotOf('range', 'LINE'), character);

      expect(range.laidByHotbarSlot).toBe(hotbarSlotTag(Hotbar.ownerId, CELL, character.identifier));
    });

    it('says so when the slot names no range to lay', () => {
      expect(run(slotOf('range', '  '), character)).toEqual({ ok: false, reason: 'empty' });
    });

    it('says so when the character holds no dice to lay out', () => {
      vi.spyOn(TestBed.inject(CharacterDiceService), 'deploy').mockReturnValue([]);

      expect(run(slotOf('diceDeploy', ''), character)).toEqual({ ok: false, reason: 'empty' });
    });

    it('takes the dice back where the character already has them out', () => {
      const dice = TestBed.inject(CharacterDiceService);
      vi.spyOn(dice, 'putAway').mockReturnValue(2);
      const deploy = vi.spyOn(dice, 'deploy');

      expect(run(slotOf('diceDeploy', ''), character)).toEqual({ ok: true });
      expect(deploy).not.toHaveBeenCalled();
    });

    describe('throwing the dice again', () => {
      /** A die of the character's, laid out where the room keeps it. */
      function dieOf(owner: GameCharacter, where = 'table'): DiceSymbol {
        const die = DiceSymbol.create('D6', DiceType.D6, 1);
        die.ownerCharacterIdentifier = owner.identifier;
        die.location.name = where;
        return die;
      }

      it("throws the character's dice out on the table, as one throw", () => {
        const roll = vi.spyOn(TestBed.inject(DiceRollService), 'roll').mockReturnValue([]);
        const first = dieOf(character);
        const second = dieOf(character);
        dieOf(GameCharacter.create('他人', 1, ''));

        expect(run(slotOf('diceRoll', ''), character)).toEqual({ ok: true });
        expect(roll).toHaveBeenCalledTimes(1);
        expect(roll.mock.calls[0][0]).toEqual([first, second]);
      });

      it('leaves the dice put away somewhere other than the table where they are', () => {
        const roll = vi.spyOn(TestBed.inject(DiceRollService), 'roll').mockReturnValue([]);
        dieOf(character, 'graveyard');

        expect(run(slotOf('diceRoll', ''), character)).toEqual({ ok: false, reason: 'noDice' });
        expect(roll).not.toHaveBeenCalled();
      });

      it('says so when the character has no dice out on the table', () => {
        expect(run(slotOf('diceRoll', ''), character)).toEqual({ ok: false, reason: 'noDice' });
      });
    });

    it('opens the panel the slot names, under a name of its own', () => {
      const panel = TestBed.inject(ObjectPanelService);
      const openSheet = vi.spyOn(panel, 'openCharacterSheet').mockImplementation(() => undefined);
      vi.spyOn(TestBed.inject(PanelService), 'closeSingle').mockReturnValue(false);

      const slot = slotOf('panel', '', { kind: 'panel', panel: 'sheet' });

      expect(run(slot, character)).toEqual({ ok: true });
      expect(openSheet.mock.calls[0][0]).toBe(character);
      expect(openSheet.mock.calls[0][1]?.single).toContain(character.identifier);
    });

    it('closes the panel again rather than opening a second one', () => {
      const panel = TestBed.inject(ObjectPanelService);
      const openSheet = vi.spyOn(panel, 'openCharacterSheet').mockImplementation(() => undefined);
      const closeSingle = vi.spyOn(TestBed.inject(PanelService), 'closeSingle').mockReturnValue(true);

      const slot = slotOf('panel', '', { kind: 'panel', panel: 'sheet' });

      expect(run(slot, character)).toEqual({ ok: true });
      expect(closeSingle).toHaveBeenCalled();
      expect(openSheet).not.toHaveBeenCalled();
    });

    it('only looks at a character that is on the table, and says which it is', () => {
      character.location.name = 'graveyard';

      expect(run(slotOf('focus', ''), character)).toEqual({ ok: false, reason: 'offTable' });
    });

    it('looks at a character on the table where it stands, through the table focus', () => {
      const focusOn = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);
      character.location.name = 'table';

      expect(run(slotOf('focus', ''), character)).toEqual({ ok: true });
      expect(focusOn).toHaveBeenCalledWith(character);
    });

    describe('looking out of the piece the slot names', () => {
      let table: GameTable;
      let firstPerson: FirstPersonService;

      beforeEach(() => {
        localStorage.removeItem(STORAGE_KEYS.firstPersonPiece);
        table = new GameTable();
        table.width = 12;
        table.height = 12;
        table.gridSize = 50;
        table.initialize();
        character.location = { name: 'table', x: 100, y: 100 };
        PeerCursor.createMyCursor();
        firstPerson = TestBed.inject(FirstPersonService);
      });

      afterEach(() => localStorage.removeItem(STORAGE_KEYS.firstPersonPiece));

      it('goes in, and the same slot comes back out again', () => {
        expect(run(slotOf('firstPerson', ''), character)).toEqual({ ok: true });
        expect(firstPerson.piece()?.identifier).toBe(character.identifier);

        expect(run(slotOf('firstPerson', ''), character)).toEqual({ ok: true });
        expect(firstPerson.showing()).toBe(false);
      });

      it('moves across from one piece to another rather than coming out', () => {
        const other = GameCharacter.create('相方', 1, '');
        other.location = { name: 'table', x: 200, y: 200 };
        firstPerson.enterSeat(other.identifier);

        expect(run(slotOf('firstPerson', ''), character)).toEqual({ ok: true });
        expect(firstPerson.piece()?.identifier).toBe(character.identifier);
      });

      it('says so when the piece it names has left the table', () => {
        character.location.name = 'graveyard';

        expect(run(slotOf('firstPerson', ''), character)).toEqual({ ok: false, reason: 'offTable' });
      });

      it('does nothing at all without a character', () => {
        expect(run(slotOf('firstPerson', ''), null)).toEqual({ ok: false, reason: 'noCharacter' });
      });
    });
  });

  describe('what needs no character', () => {
    describe('an entry of the menu', () => {
      it('presses the entry it names, with nobody to act as', () => {
        const press = vi.spyOn(TestBed.inject(MenuCommandService), 'run').mockReturnValue('done');
        const slot = slotOf('menu', '', { kind: 'menu', command: 'jukebox' });

        expect(run(slot, null)).toEqual({ ok: true });
        expect(press).toHaveBeenCalledWith(menuCommandOf('jukebox'));
      });

      it('keeps the entry out of the slot value, so a version that reads it as chat sends nothing', () => {
        const slot = slotOf('menu', '', { kind: 'menu', command: 'jukebox' });

        expect(slot.argument).toBe('');
        expect(slot.options).toEqual({ kind: 'menu', command: 'jukebox' });
      });

      it('says so when the entry is gone or never chosen', () => {
        const press = vi.spyOn(TestBed.inject(MenuCommandService), 'run');

        expect(run(slotOf('menu', '', { kind: 'menu', command: 'no-such-entry' }), null)).toEqual({
          ok: false,
          reason: 'notFound',
        });
        expect(run(slotOf('menu', ''), null)).toEqual({ ok: false, reason: 'empty' });
        expect(press).not.toHaveBeenCalled();
      });

      it('says why when the menu would not press the entry either', () => {
        const press = vi.spyOn(TestBed.inject(MenuCommandService), 'run');
        const slot = slotOf('menu', '', { kind: 'menu', command: 'jukebox' });

        press.mockReturnValue('notOffered');
        expect(run(slot, null)).toEqual({ ok: false, reason: 'notAllowed' });
        press.mockReturnValue('noHost');
        expect(run(slot, null)).toEqual({ ok: false, reason: 'unavailable' });
        press.mockReturnValue('unavailable');
        expect(run(slot, null)).toEqual({ ok: false, reason: 'unavailable' });
      });
    });

    it('plays a sound for the room, or for this screen alone', () => {
      const play = vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
      const playLocal = vi.spyOn(SoundEffect, 'playLocal').mockImplementation(() => undefined);
      vi.spyOn(TestBed.inject(AudioStorage), 'get').mockReturnValue({ identifier: 'dice-roll' } as never);

      expect(run(slotOf('sound', 'dice-roll'), null)).toEqual({ ok: true });
      expect(play).toHaveBeenCalledWith('dice-roll');

      const quiet = slotOf('sound', 'dice-roll', { kind: 'sound', local: true });
      run(quiet, null);
      expect(playLocal).toHaveBeenCalledWith('dice-roll');
    });

    it('says so when the room holds no such sound', () => {
      vi.spyOn(TestBed.inject(AudioStorage), 'get').mockReturnValue(null);

      expect(run(slotOf('sound', 'gone'), null)).toEqual({ ok: false, reason: 'notFound' });
    });

    it('finds a cut-in by name where the identifier came from another room', () => {
      const cutIn = new CutIn('cut-in-here');
      cutIn.name = '幕間';
      cutIn.initialize();
      const launch = vi.spyOn(TestBed.inject(CutInService), 'launch').mockReturnValue(true);
      const slot = slotOf('cutIn', 'cut-in-from-elsewhere');
      slot.valueName = '幕間';

      expect(run(slot, null)).toEqual({ ok: true });
      expect(launch).toHaveBeenCalledWith(cutIn);
    });

    describe('a scene slot', () => {
      function sceneSlot(identifier: string, name = '', keepBgm = false, keepCast = false): HotbarSlot {
        return slotOf('scene', '', { kind: 'scene', scene: identifier, sceneName: name, keepBgm, keepCast });
      }

      it('puts the scene on for the game master, by name where the identifier came from another room', async () => {
        PeerCursor.createMyCursor();
        PeerCursor.myCursor.role = PeerRole.GameMaster;
        const scene = new BoardScene();
        scene.name = '夜の村';
        scene.initialize();
        const apply = vi.spyOn(TestBed.inject(BoardSceneService), 'apply').mockReturnValue(true);

        expect(run(sceneSlot('elsewhere', '夜の村', true), null)).toEqual({ ok: true });
        await vi.waitFor(() => expect(apply).toHaveBeenCalledWith(scene, { bgm: false, cast: true }));
      });

      it('does nothing for a player, and says so where the scene is gone', () => {
        PeerCursor.createMyCursor();
        const scene = new BoardScene();
        scene.initialize();

        PeerCursor.myCursor.role = PeerRole.Player;
        expect(run(sceneSlot(scene.identifier), null)).toEqual({ ok: false, reason: 'notAllowed' });

        PeerCursor.myCursor.role = PeerRole.GameMaster;
        expect(run(sceneSlot('gone'), null)).toEqual({ ok: false, reason: 'notFound' });
      });

      it('leaves the value an older version would say in the chat empty', () => {
        expect(sceneSlot('scene-1', '夜の村').argument).toBe('');
      });
    });

    it('says so when the cut-in it points at is gone', () => {
      expect(run(slotOf('cutIn', 'no-such-cut-in'), null)).toEqual({ ok: false, reason: 'notFound' });
    });

    it('runs the slots a group names, in the order they were chosen', () => {
      const hotbar = Hotbar.ensureMine()!;
      const first = emptyHotbarSlotDraft('prefill');
      first.value = '一つ目';
      hotbar.put(0, 1, first);
      const second = emptyHotbarSlotDraft('prefill');
      second.value = '二つ目';
      hotbar.put(0, 2, second);
      const request = vi.spyOn(TestBed.inject(UiSignalService), 'requestChatInputText');

      const group = slotOf('group', '', {
        kind: 'group',
        steps: [
          { page: 0, slotIndex: 2, slotIdentifier: '', delayMs: 0 },
          { page: 0, slotIndex: 1, slotIdentifier: '', delayMs: 0 },
        ],
      });

      expect(run(group, null)).toEqual({ ok: true });
      expect(request.mock.calls.map((call) => call[0])).toEqual(['二つ目', '一つ目']);
    });

    it('follows a step to wherever the reader moved the slot it names', () => {
      const hotbar = Hotbar.ensureMine()!;
      const moved = emptyHotbarSlotDraft('prefill');
      moved.value = '動かした枠';
      const slot = hotbar.put(0, 1, moved)!;
      const request = vi.spyOn(TestBed.inject(UiSignalService), 'requestChatInputText');
      const group = slotOf('group', '', {
        kind: 'group',
        steps: [{ page: 0, slotIndex: 1, slotIdentifier: slot.identifier, delayMs: 0 }],
      });

      hotbar.move({ page: 0, slotIndex: 1 }, { page: 0, slotIndex: 7 });

      expect(run(group, null)).toEqual({ ok: true });
      expect(request).toHaveBeenCalledWith('動かした枠');
    });

    it('marks what a moved step lays for the cell that step sits in now', () => {
      const hotbar = Hotbar.ensureMine()!;
      const draft = emptyHotbarSlotDraft('range');
      draft.value = 'LINE';
      draft.characterIdentifier = character.identifier;
      draft.characterName = character.name;
      const slot = hotbar.put(0, 1, draft)!;
      const range = RangeArea.create('射程範囲', 1, 4, 100);
      vi.spyOn(TestBed.inject(TabletopActionService), 'createRangeArea').mockReturnValue(range);
      const group = slotOf('group', '', {
        kind: 'group',
        steps: [{ page: 0, slotIndex: 1, slotIdentifier: slot.identifier, delayMs: 0 }],
      });

      hotbar.move({ page: 0, slotIndex: 1 }, { page: 0, slotIndex: 7 });
      expect(run(group, null)).toEqual({ ok: true });

      expect(range.laidByHotbarSlot).toBe(
        hotbarSlotTag(Hotbar.ownerId, { page: 0, slotIndex: 7 }, character.identifier)
      );
    });

    it('passes over a step whose slot has gone while it waited its turn', () => {
      vi.useFakeTimers();
      try {
        const hotbar = Hotbar.ensureMine()!;
        const first = emptyHotbarSlotDraft('prefill');
        first.value = '一つ目';
        hotbar.put(0, 1, first);
        const second = emptyHotbarSlotDraft('prefill');
        second.value = '二つ目';
        hotbar.put(0, 2, second);
        const request = vi.spyOn(TestBed.inject(UiSignalService), 'requestChatInputText');
        const group = slotOf('group', '', {
          kind: 'group',
          steps: [
            { page: 0, slotIndex: 1, slotIdentifier: '', delayMs: 0 },
            { page: 0, slotIndex: 2, slotIdentifier: '', delayMs: 500 },
          ],
        });

        run(group, null);
        hotbar.clear(0, 2);
        vi.advanceTimersByTime(500);

        expect(request.mock.calls.map((call) => call[0])).toEqual(['一つ目']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('waits between the steps it was asked to space out', () => {
      vi.useFakeTimers();
      try {
        const hotbar = Hotbar.ensureMine()!;
        const first = emptyHotbarSlotDraft('prefill');
        first.value = '一つ目';
        hotbar.put(0, 1, first);
        const second = emptyHotbarSlotDraft('prefill');
        second.value = '二つ目';
        hotbar.put(0, 2, second);
        const request = vi.spyOn(TestBed.inject(UiSignalService), 'requestChatInputText');

        const group = slotOf('group', '', {
          kind: 'group',
          steps: [
            { page: 0, slotIndex: 1, slotIdentifier: '', delayMs: 0 },
            { page: 0, slotIndex: 2, slotIdentifier: '', delayMs: 500 },
          ],
        });

        expect(run(group, null)).toEqual({ ok: true });
        expect(request.mock.calls.map((call) => call[0])).toEqual(['一つ目']);

        vi.advanceTimersByTime(500);
        expect(request.mock.calls.map((call) => call[0])).toEqual(['一つ目', '二つ目']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('says why nothing happened when every step it ran refused', () => {
      const hotbar = Hotbar.ensureMine()!;
      hotbar.put(0, 1, emptyHotbarSlotDraft('chat'));
      const group = slotOf('group', '', {
        kind: 'group',
        steps: [{ page: 0, slotIndex: 1, slotIdentifier: '', delayMs: 0 }],
      });

      expect(run(group, character)).toEqual({ ok: false, reason: 'empty' });
    });

    it('passes over a step that is a group of its own, and says so when none is left', () => {
      const hotbar = Hotbar.ensureMine()!;
      hotbar.put(0, 1, emptyHotbarSlotDraft('group'));

      const group = slotOf('group', '', {
        kind: 'group',
        steps: [{ page: 0, slotIndex: 1, slotIdentifier: '', delayMs: 0 }],
      });

      expect(run(group, null)).toEqual({ ok: false, reason: 'empty' });
    });

    it('says so when a group names nothing at all', () => {
      expect(run(slotOf('group', ''), null)).toEqual({ ok: false, reason: 'empty' });
    });

    it('loads the chat box without sending', () => {
      const request = vi.spyOn(TestBed.inject(UiSignalService), 'requestChatInputText');

      expect(run(slotOf('prefill', '/w gm '), null)).toEqual({ ok: true });
      expect(request).toHaveBeenCalledWith('/w gm ');
    });

    it('moves the turn on', () => {
      const next = vi.spyOn(TestBed.inject(TurnOrderService), 'next').mockImplementation(() => undefined);

      expect(run(slotOf('turn', ''), null)).toEqual({ ok: true });
      expect(next).toHaveBeenCalled();
    });

    it('reaches for nothing at all when the cut-in is gone, whichever way it would have played', () => {
      const cutInService = TestBed.inject(CutInService);
      const launchSoundOnly = vi.spyOn(cutInService, 'launchSoundOnly').mockReturnValue(true);
      const launch = vi.spyOn(cutInService, 'launch').mockReturnValue(true);

      expect(run(slotOf('cutIn', 'no-such-cut-in', { kind: 'cutIn', soundOnly: true }), null)).toEqual({
        ok: false,
        reason: 'notFound',
      });
      expect(launchSoundOnly).not.toHaveBeenCalled();
      expect(launch).not.toHaveBeenCalled();
    });
  });

  it('says a slot with nothing in it is empty', () => {
    expect(run(slotOf('chat', '   '), character)).toEqual({ ok: false, reason: 'empty' });
    expect(run(slotOf('sound', ''), null)).toEqual({ ok: false, reason: 'empty' });
  });

  describe('an effect put on the ground', () => {
    function fieldPreset(): { identifier: string; name: string } {
      const preset = { identifier: 'preset', name: '毒沼' };
      vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(preset as never);
      return preset;
    }

    function fields(): EffectField[] {
      return ObjectStore.instance.getObjects<EffectField>(EffectField);
    }

    it('puts it where the piece stands, and takes it away when pressed again', () => {
      fieldPreset();
      const slot = slotOf('effect', '毒沼', { kind: 'effect', mode: 'field', onSelf: false });
      const cell = { page: 0, slotIndex: 3 };

      expect(run(slot, character, cell)).toEqual({ ok: true });
      expect(fields()).toHaveLength(1);

      expect(run(slot, character, cell)).toEqual({ ok: true });
      expect(fields()).toHaveLength(0);
    });

    it('puts it by the corner the page stands effects at for the piece, in the room', () => {
      fieldPreset();
      vi.spyOn(TestBed.inject(PiecePlaceService), 'fieldCornerOf').mockReturnValue({ x: 950, y: 975, z: 0 });

      run(slotOf('effect', '毒沼', { kind: 'effect', mode: 'field', onSelf: false }), character, {
        page: 0,
        slotIndex: 3,
      });

      expect([fields()[0].location.x, fields()[0].location.y, fields()[0].posZ]).toEqual([950, 975, 0]);
    });

    it('leaves one the master has put out of sight, and puts another', () => {
      fieldPreset();
      const slot = slotOf('effect', '毒沼', { kind: 'effect', mode: 'field', onSelf: false });
      const cell = { page: 0, slotIndex: 3 };
      run(slot, character, cell);
      const hidden = fields()[0];
      hidden.setLocation(CONCEALED_LOCATION);

      expect(run(slot, character, cell)).toEqual({ ok: true });

      expect(fields()).toHaveLength(2);
      expect(fields()).toContain(hidden);
    });

    it('takes away only what its own slot put there', () => {
      fieldPreset();
      const mine = slotOf('effect', '毒沼', { kind: 'effect', mode: 'field', onSelf: false });
      const other = slotOf('effect', '毒沼', { kind: 'effect', mode: 'field', onSelf: false });

      run(mine, character, { page: 0, slotIndex: 3 });
      run(other, character, { page: 0, slotIndex: 4 });
      expect(fields()).toHaveLength(2);

      run(mine, character, { page: 0, slotIndex: 3 });

      expect(fields()).toHaveLength(1);
    });
  });

  describe('an effect told to pay no heed to what is targeted', () => {
    it('plays on the piece that pressed it', () => {
      const preset = { identifier: 'preset', name: '守り' };
      vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(preset as never);
      const fire = vi.spyOn(TestBed.inject(EffectCastService), 'fire').mockReturnValue({} as never);
      const atTargets = vi.spyOn(TestBed.inject(EffectTargetingService), 'castFrom');

      const slot = slotOf('effect', '守り', { kind: 'effect', mode: 'cast', onSelf: true });

      expect(run(slot, character)).toEqual({ ok: true });
      expect(fire).toHaveBeenCalledWith(preset, [character], null);
      expect(atTargets).not.toHaveBeenCalled();
    });

    it('goes at what is targeted where it is not told to', () => {
      const preset = { identifier: 'preset', name: '一撃' };
      vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(preset as never);
      const atTargets = vi.spyOn(TestBed.inject(EffectTargetingService), 'castFrom').mockReturnValue({} as never);

      const slot = slotOf('effect', '一撃', { kind: 'effect', mode: 'cast', onSelf: false });

      expect(run(slot, character)).toEqual({ ok: true });
      expect(atTargets).toHaveBeenCalledWith(preset, character);
    });

    it('counts as run an effect held ready for want of a target, and as failed one nothing came of', () => {
      const preset = { identifier: 'preset', name: '一撃' };
      vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(preset as never);
      const castFrom = vi.spyOn(TestBed.inject(EffectTargetingService), 'castFrom').mockReturnValue('held');

      expect(run(slotOf('effect', '一撃'), character)).toEqual({ ok: true });

      castFrom.mockReturnValue(null);
      expect(run(slotOf('effect', '一撃'), character)).toEqual({ ok: false, reason: 'notFound' });
    });
  });

  describe('changing how a piece looks', () => {
    const LEAVES_THE_LOOK = parseHotbarPayload('appearance', '') as HotbarPayload & { kind: 'appearance' };

    function lookOf(
      image: number,
      portrait: number,
      size: number,
      pictureEffect: PictureEffectAction = 'keep',
      pictureEffectCode = ''
    ): HotbarPayload {
      return { ...LEAVES_THE_LOOK, image, portrait, size, pictureEffect, pictureEffectCode };
    }

    function picturesOf(count: number): void {
      const images = character.imageDataElement;
      if (!images) return;
      for (let index = images.children.length; index < count; index += 1) {
        images.appendChild(DataElement.create('imageIdentifier', `picture-${index}`, { type: 'image' }, ''));
      }
    }

    function pictureIndex(): number {
      return Number(character.detailDataElement?.getFirstElementByName('ICON')?.currentValue);
    }

    it('puts on the picture, the portrait and the size it was given', () => {
      picturesOf(3);

      const slot = slotOf('appearance', '', lookOf(2, 1, 3));

      expect(run(slot, character)).toEqual({ ok: true });
      expect(pictureIndex()).toBe(2);
      expect(character.selectedPortraitIndex).toBe(1);
      expect(character.size).toBe(3);
    });

    it('leaves alone every part it was not given', () => {
      picturesOf(3);
      character.selectedPortraitIndex = 2;
      character.size = 4;
      const slot = slotOf('appearance', '', lookOf(1, -1, 0));

      expect(run(slot, character)).toEqual({ ok: true });
      expect(pictureIndex()).toBe(1);
      expect(character.selectedPortraitIndex).toBe(2);
      expect(character.size).toBe(4);
    });

    it('holds a picture the character does not have to the last one it does', () => {
      picturesOf(2);

      expect(run(slotOf('appearance', '', lookOf(9, -1, 0)), character)).toEqual({
        ok: true,
      });
      expect(pictureIndex()).toBe(1);
    });

    it('puts on the pictures it was given wherever they have been moved to', () => {
      picturesOf(4);
      const images = character.imageDataElement!;
      const given = { image: 1, imagePicture: 'picture-1', portrait: 3, portraitPicture: 'picture-3' };
      const slot = slotOf('appearance', '', { ...LEAVES_THE_LOOK, ...given });
      images.insertBefore(images.children[3], images.children[0]);

      expect(run(slot, character)).toEqual({ ok: true });
      expect(pictureIndex()).toBe(2);
      expect(character.selectedPortraitIndex).toBe(0);
    });

    it('changes the shape in one press: the folder of portraits, the picture that folder has for the piece, and the size', () => {
      picturesOf(4);
      const images = character.imageDataElement!;
      addPortraitFolder(images, '変身後');
      putPortraitsIn(images.children.slice(2) as DataElement[], '変身後');
      setFolderPiece(images, '変身後', 'picture-3');

      expect(run(slotOf('appearance', '', { ...LEAVES_THE_LOOK, folder: '変身後', size: 2 }), character)).toEqual({
        ok: true,
      });
      expect([pictureIndex(), character.selectedPortraitIndex, character.size]).toEqual([3, 2, 2]);

      expect(run(slotOf('appearance', '', { ...LEAVES_THE_LOOK, folder: '', image: 0 }), character)).toEqual({
        ok: true,
      });
      expect([pictureIndex(), character.selectedPortraitIndex]).toEqual([0, 0]);
    });

    it('says a folder the character has none of is not there, the rest of the look put on', () => {
      const slot = slotOf('appearance', '', { ...LEAVES_THE_LOOK, folder: '別衣装', size: 3 });

      expect(run(slot, character)).toEqual({ ok: false, reason: 'notFound' });
      expect(character.size).toBe(3);
    });

    it('says so rather than pressing for nothing', () => {
      const slot = slotOf('appearance', '', lookOf(-1, -1, 0));

      expect(run(slot, character)).toEqual({ ok: false, reason: 'empty' });
    });

    it('needs a character, like the rest of what acts on one', () => {
      const slot = slotOf('appearance', '', lookOf(0, -1, 0));

      expect(run(slot, null)).toEqual({ ok: false, reason: 'noCharacter' });
    });

    it('lays the effects on the picture it was given in place of those before, and takes them all off', () => {
      character.pictureEffects = 'color:mono motion:sway';

      expect(run(slotOf('appearance', '', lookOf(-1, -1, 0, 'lay', 'blink:flash/green')), character)).toEqual({
        ok: true,
      });
      expect(character.pictureEffects).toBe('blink:flash/green');

      expect(run(slotOf('appearance', '', lookOf(-1, -1, 0, 'clear')), character)).toEqual({ ok: true });
      expect(character.pictureEffects).toBe('');
    });

    it('leaves the effects alone where told to, or given a code naming none it knows, and then has nothing to do', () => {
      character.pictureEffects = 'color:mono';

      expect(run(slotOf('appearance', '', lookOf(-1, -1, 0, 'keep', 'blink:blink')), character)).toEqual({
        ok: false,
        reason: 'empty',
      });
      expect(run(slotOf('appearance', '', lookOf(-1, -1, 0, 'lay', 'aura:spin')), character)).toEqual({
        ok: false,
        reason: 'empty',
      });
      expect(character.pictureEffects).toBe('color:mono');
    });

    it('changes the rest but not the effects of a piece the reader may not change them on, and says so', () => {
      sitAsPlayerInRoom('me');
      character.owner = 'someone';
      keepPlayersToOwnPieces(true);
      try {
        expect(run(slotOf('appearance', '', lookOf(-1, -1, 2, 'lay', 'color:mono')), character)).toEqual({
          ok: false,
          reason: 'notAllowed',
        });
        expect([character.size, character.pictureEffects]).toEqual([2, '']);
      } finally {
        keepPlayersToOwnPieces(false);
      }
    });
  });
});
