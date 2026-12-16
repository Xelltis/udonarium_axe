import { TestBed } from '@angular/core/testing';
import { CardGameService } from '@axe/application/card/card-game.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { EffectFieldService } from '@axe/application/effect/effect-field.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import type { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import {
  type ContextMenuAction,
  type ContextMenuRadialGroup,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { buildMultiSelectionContextMenu } from '@axe/application/ui/multi-selection-context-menu';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { buildCopyAction, copyPartsAlong } from '@axe/application/ui/tabletop-context-menu-actions';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { emitImageDropped, emitXmlLoaded } from '@axe/core/event/domain-events';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { Coin } from '@axe/domain/coin/coin';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { EffectField } from '@axe/domain/effect/effect-field';
import type { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import type { HotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { AgentGmTools } from '@axe/features/agent-tools/agent-gm-tools.service';
import { AgentKindTools } from '@axe/features/agent-tools/agent-kind-tools.service';
import { AgentPieceTools } from '@axe/features/agent-tools/agent-piece-tools.service';
import { buildCardContextMenu } from '@axe/features/card/card/card-context-menu';
import { buildCardStackContextMenu } from '@axe/features/card/card-stack/card-stack-context-menu';
import { GameCharacterGeneratorComponent } from '@axe/features/character/game-character-generator/game-character-generator.component';
import { GameCharacterSheetComponent } from '@axe/features/character/game-character-sheet/game-character-sheet.component';
import { SheetSaveButtonsComponent } from '@axe/features/character/game-character-sheet/sheet-save-buttons.component';
import { ChatMessageComponent } from '@axe/features/chat/chat-message/chat-message.component';
import { buildCoinContextMenu } from '@axe/features/coin/coin/coin-context-menu';
import { DiceSymbolSheetComponent } from '@axe/features/dice/dice-symbol-sheet/dice-symbol-sheet.component';
import { buildEffectLibraryContextMenu } from '@axe/features/effect/effect-library-panel/effect-library-context-menu';
import { HotbarRunnerService } from '@axe/features/hotbar/hotbar-runner.service';
import { buildInventoryObjectContextMenu } from '@axe/features/inventory/game-object-inventory/game-object-inventory-context-menu';
import { MODEL_DRAG_TYPE } from '@axe/features/media/model-library/attach-model';
import { ModelDropEventHandlerService } from '@axe/features/media/model-library/model-drop-event-handler.service';
import type { CreateEntry } from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';
import { buildFloorPictureContextMenu } from '@axe/features/tabletop/floor-picture/floor-picture-context-menu';
import { buildGameTableMaskContextMenu } from '@axe/features/tabletop/game-table-mask/game-table-mask-context-menu';
import { GameTableMaskSheetComponent } from '@axe/features/tabletop/game-table-mask-sheet/game-table-mask-sheet.component';
import { ImageDropEventHandlerService } from '@axe/features/tabletop/image-drop/image-drop-event-handler.service';
import { LightSourceComponent } from '@axe/features/tabletop/light-source/light-source.component';
import { buildRangeContextMenuModel } from '@axe/features/tabletop/range/range-context-menu';
import { RangeDockingCharacterComponent } from '@axe/features/tabletop/range-docking-character/range-docking-character.component';
import { buildTerrainContextMenuModel } from '@axe/features/tabletop/terrain/terrain-context-menu';
import { buildWhiteBoardContextMenu } from '@axe/features/tabletop/white-board/white-board-context-menu';
import {
  keepPlayersFromMaking,
  keepPlayersToOwnPieces,
  pieceHeldBy,
  sitAsPlayerInRoom,
} from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** One way a thing is made on the table: what sets it off, through whichever menu, sheet, drop, file or tool does. */
interface WayToMake {
  readonly name: string;
  readonly make: (laid: Laid) => unknown;
}

/** What a way did: made something on the table, or nothing. */
type Made = 'made' | 'nothing';

/** What each way is tried on, laid afresh for each. */
interface Laid {
  readonly table: GameTable;
  readonly piece: GameCharacter;
  readonly card: Card;
  readonly stack: CardStack;
  readonly coin: Coin;
  readonly die: DiceSymbol;
  readonly note: TextNote;
  readonly board: WhiteBoard;
  readonly block: Terrain;
  readonly mask: GameTableMask;
  readonly picture: FloorPicture;
  readonly range: RangeArea;
}

/** Every kind a way here may make, whose things are counted before and after it. */
const MADE_KINDS = [
  GameCharacter,
  Card,
  CardStack,
  Coin,
  DiceSymbol,
  TextNote,
  WhiteBoard,
  Terrain,
  GameTableMask,
  FloorPicture,
  LightSource,
  RangeArea,
  TableAmbience,
  TableRuler,
  EffectField,
] as const;

/** What the create menu asks about before it makes it, in a window of its own: a picture, a deck, many dice. */
const ASKS_FIRST = ['floorPicture', 'deck', 'dice-many'];

/** The entries of a menu that make something on the table, by the names they are shown under. */
const MAKING_ENTRIES = new Set([
  'feature.tabletop.contextMenu.copy',
  'feature.whiteBoard.contextMenu.copy',
  'feature.tabletop.selection.copyAll',
  'feature.tabletop.contextMenu.createObject',
  'feature.effect.placeField',
  'feature.card.contextMenu.createStack',
  'feature.cardStack.contextMenu.splitByPeers',
]);

/**
 * Has a thing copied come out as a fresh one of its kind, as happy-dom cannot read a thing back from
 * the XML it is written to, which a copy is made by.
 */
function copiesAsFreshOnes(): void {
  vi.spyOn(GameObject.prototype, 'clone').mockImplementation(function (this: GameObject) {
    const copy = ObjectFactory.instance.create(this.aliasName)!;
    copy.initialize();
    return copy;
  });
}

/** Marks what a file brings in here, so that reading it is seen rather than done. */
const BROUGHT_IN = 'data-making-limit-spec';

const t = (key: string) => key;
const signal = new AbortController().signal;
const at = { x: 50, y: 50, z: 0 };
const preset = { identifier: 'making-limit-preset', name: '毒沼' } as EffectPreset;
const modelId = 'c'.repeat(64);

describe('every way a thing is made on the table, where the room offers players nothing to make', () => {
  let cursor: PeerCursor;
  const read: string[] = [];
  const inventory = { notifyInventoryUpdate: () => undefined } as unknown as GameObjectInventoryService;

  const ai = (tool: string, args: Record<string, unknown>) =>
    TestBed.inject(AgentKindTools).handlers[tool](args, { signal });

  /** The create menu as the menus of the objects on the table offer it, making a note where it is pressed. */
  const notesOnly = {
    menuAt: () => [{ name: 'note', action: () => TextNote.create('メモ', '', 14, 3, 3) }],
  };

  /** What a file holds, written under a kind's name. */
  function written(tagName: string): Element {
    return new DOMParser().parseFromString(`<${tagName} ${BROUGHT_IN}=""/>`, 'application/xml').documentElement;
  }

  /** The entries of the create menu that lay a range, which a player offered nothing else to make still has. */
  const RANGE_ENTRIES = ['range', 'solidRange'];

  /** The entries of the create menu now, the ones laying a range in or out. */
  function createEntries(ranges: 'ranges' | 'others'): CreateEntry[] {
    return TestBed.inject(CreateObjectMenuService)
      .entries()
      .filter((entry) => RANGE_ENTRIES.includes(entry.id) === (ranges === 'ranges'));
  }

  /** Makes every thing the create menu offers that is made at once, without asking which first. */
  function makeEvery(entries: readonly CreateEntry[]): void {
    for (const entry of entries) {
      if (ASKS_FIRST.includes(entry.id)) continue;
      entry.make?.(at);
      makeEvery(entry.children ?? []);
    }
  }

  /**
   * Every entry a menu opened with these entries and groups shows this reader, as the menu service
   * leaves them.
   */
  function shownFrom(menu: { actions: ContextMenuAction[]; radialGroups?: ContextMenuRadialGroup[] }) {
    const shown = { position: { x: 0, y: 0 }, actions: [] as ContextMenuAction[], radialGroups: [] };
    const place = {
      length: 0,
      injector: { get: () => class {} },
      createComponent: () => ({ injector: { get: () => shown }, onDestroy: () => undefined }),
    };
    (TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }).openComponent(
      class {},
      { x: 1, y: 1 },
      menu.actions,
      menu.radialGroups ?? [],
      0,
      true,
      1,
      1,
      0,
      0,
      undefined,
      undefined,
      place
    );
    return [...shown.actions, ...(shown.radialGroups as ContextMenuRadialGroup[]).flatMap((group) => group.actions)];
  }

  /** Presses every entry shown that makes something, and every entry under one. */
  function pressMaking(entries: readonly ContextMenuAction[], under = false): void {
    for (const entry of entries) {
      if (entry.enabled === false || (!under && !MAKING_ENTRIES.has(entry.name))) continue;
      entry.action?.();
      if (entry.subActions) pressMaking(entry.subActions, true);
    }
  }

  /** The menu of the card laid, gathering the cards into a stack as the card's own menu does. */
  function cardMenuOf(l: Laid): ContextMenuAction[] {
    const nothing = () => undefined;
    const callbacks = {
      onCreateStack: () => void TestBed.inject(CardGameService).stackUp(l.card, [l.card]),
      onOverlappingToHand: nothing,
      onToHandOf: nothing,
      onShowDetail: nothing,
      onAssignCutIn: nothing,
      onPickTarget: nothing,
      onClearTarget: nothing,
    };
    return buildCardContextMenu(l.card, 50, TestBed.inject(CardGameService), callbacks, [], t);
  }

  /** The menu of the stack laid, split for two seats as the stack's own menu does. */
  function stackMenuOf(l: Laid): ContextMenuAction[] {
    const nothing = () => undefined;
    const split = () => TestBed.inject(CardGameService).split(l.stack);
    return buildCardStackContextMenu(
      l.stack,
      50,
      nothing,
      nothing,
      nothing,
      split,
      2,
      nothing,
      nothing,
      nothing,
      nothing,
      nothing,
      t
    );
  }

  /** Opens a menu as the menu service does and presses whatever of it makes something. */
  function pressMakingOf(menu: { actions: ContextMenuAction[]; radialGroups?: ContextMenuRadialGroup[] }): void {
    pressMaking(shownFrom(menu));
  }

  /** Lets go of a model dragged from the list of models over the table, where it lands on nothing. */
  function dropModel(): void {
    const event = new Event('drop', { bubbles: true, cancelable: true }) as DragEvent;
    Object.defineProperty(event, 'clientX', { value: 10 });
    Object.defineProperty(event, 'clientY', { value: 20 });
    Object.defineProperty(event, 'dataTransfer', {
      value: { types: [MODEL_DRAG_TYPE], getData: (type: string) => (type === MODEL_DRAG_TYPE ? modelId : '') },
    });
    document.dispatchEvent(event);
  }

  /** A slot of a hotbar of this seat's own, holding what the draft does. */
  function hotbarSlot(kind: 'effect' | 'range', value: string, payload?: HotbarPayload) {
    const hotbar = new Hotbar(`Hotbar_for_making_limit_${ObjectStore.instance.getObjects(Hotbar).length}`);
    hotbar.initialize();
    const draft = emptyHotbarSlotDraft(kind);
    draft.value = value;
    if (payload) draft.payload = payload;
    return hotbar.put(0, 0, draft)!;
  }

  /** Waits out what a way set going and did not wait for, as a window asked of answering. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  /**
   * Every way a person makes something on the table that the room keeps from a player offered nothing
   * to make: the create menu and what it asks first, the floor, drops of pictures and models, files,
   * a line laid as a note, effects and rulers left standing, the copy entries of every menu and sheet,
   * the making entries of the menus of things on the table, and the AI. A way added to make a thing
   * belongs here.
   */
  const WAYS_TO_MAKE: readonly WayToMake[] = [
    {
      name: 'making what the create menu offers, the ranges aside',
      make: () => makeEvery(createEntries('others')),
    },
    {
      name: 'making several dice at once from the create menu',
      make: async () => {
        vi.spyOn(TestBed.inject(ModalService), 'openLazy').mockResolvedValue({ typeIndex: 0, count: 2 });
        const dice = TestBed.inject(CreateObjectMenuService)
          .entries()
          .find((entry) => entry.id === 'dice');
        dice?.children?.find((entry) => entry.id === 'dice-many')?.make?.(at);
        await settle();
      },
    },
    {
      name: 'laying a picture on the floor',
      make: (l) =>
        TestBed.inject(FloorPictureService).lay(l.table, { identifier: 'map', name: '地図', size: null }, at),
    },
    { name: 'copying a picture laid on the floor', make: (l) => TestBed.inject(FloorPictureService).copy(l.picture) },
    {
      name: 'dropping a picture on the table',
      make: () => emitImageDropped({ identifier: 'dropped', fileName: 'ゴブリン.png', dropPoint: { x: 10, y: 20 } }),
    },
    { name: 'dropping a model on the table', make: () => dropModel() },
    { name: 'bringing a note in from a file', make: () => emitXmlLoaded({ xmlElement: written('text-note') }) },
    { name: 'bringing a die in from a file', make: () => emitXmlLoaded({ xmlElement: written('dice-symbol') }) },
    {
      name: 'laying a chat line on the table as a note',
      make: () => {
        const message = new ChatMessage();
        message.initialize();
        message.from = 'me';
        message.name = '勇者';
        message.text = '世界を救うのだ';
        const fixture = TestBed.createComponent(ChatMessageComponent);
        fixture.componentRef.setInput('chatMessage', message);
        fixture.componentInstance.clickShareAsMemo();
        fixture.destroy();
        message.destroy();
      },
    },
    {
      name: 'leaving an effect standing from the menu of the effect library',
      make: () => {
        const nothing = () => undefined;
        pressMakingOf({
          actions: buildEffectLibraryContextMenu(
            preset,
            {
              onEdit: nothing,
              onDuplicate: nothing,
              onPreview: nothing,
              onInsertToken: nothing,
              onPlaceField: () => TestBed.inject(EffectFieldService).place(preset, 0, 0, 0),
              onAddToHotbar: nothing,
              onExport: nothing,
              onRemove: nothing,
            },
            t
          ),
        });
      },
    },
    {
      name: 'leaving an effect standing from a hotbar slot',
      make: (l) => {
        vi.spyOn(TestBed.inject(EffectLibraryService), 'findByName').mockReturnValue(preset);
        const slot = hotbarSlot('effect', preset.name, { kind: 'effect', mode: 'field', onSelf: false });
        TestBed.inject(HotbarRunnerService).run(slot, l.piece, { page: 0, slotIndex: 1 });
      },
    },
    {
      name: 'leaving a ruler lying on the table',
      make: () => {
        const ruler = TestBed.inject(RulerService);
        ruler.laid.set({ from: { x: 0, y: 0, z: 0 }, to: { x: 100, y: 0, z: 0 } });
        ruler.leaveOnTable();
        ruler.putAway();
      },
    },
    {
      name: 'the copy entry the menus of a piece, a block, a range, a light, a note, a ruler and a die share',
      make: (l) => pressMakingOf({ actions: [buildCopyAction(l.piece, 50, t), buildCopyAction(l.die, 50, t)] }),
    },
    {
      name: 'every making entry of the menu of a card',
      make: (l) => pressMakingOf({ actions: cardMenuOf(l) }),
    },
    {
      name: 'every making entry of the menu of a stack of cards',
      make: (l) => {
        vi.spyOn(TestBed.inject(CardGameService), 'splitSeats').mockReturnValue(2);
        pressMakingOf({ actions: stackMenuOf(l) });
      },
    },
    {
      name: 'every making entry of the menu of a coin',
      make: (l) =>
        pressMakingOf({
          actions: buildCoinContextMenu(l.coin, 50, { onFlip: () => undefined, onShowDetail: () => undefined }, t),
        }),
    },
    {
      name: 'every making entry of the menu of a white board',
      make: (l) => {
        const nothing = () => undefined;
        pressMakingOf({
          actions: buildWhiteBoardContextMenu(
            l.board,
            { takesOff: false, takesDown: true, putsAwayTutorial: true },
            t,
            {
              onDraw: nothing,
              onCastPlace: nothing,
              onDetachAll: nothing,
              onCopy: (board) => l.table.appendChild(board.clone()),
              onSave: nothing,
              onDelete: nothing,
              onPutAwayTutorial: nothing,
              onClearToBlankTable: nothing,
            }
          ),
        });
      },
    },
    {
      name: 'every making entry of the menu of a block',
      make: (l) =>
        pressMakingOf(buildTerrainContextMenuModel(l.block, 50, at, inventory, notesOnly, () => undefined, t)),
    },
    {
      name: 'every making entry of the menu of a mask',
      make: (l) =>
        pressMakingOf({
          actions: buildGameTableMaskContextMenu({
            mask: l.mask,
            gridSize: 50,
            objectPosition: at,
            inventoryService: inventory,
            createMenu: notesOnly,
            onStartScratch: () => undefined,
            onFinishScratch: () => undefined,
            onCancelScratch: () => undefined,
            onEdit: () => undefined,
            t,
          }),
        }),
    },
    {
      name: 'every making entry of the menu of a range',
      make: (l) =>
        pressMakingOf(
          buildRangeContextMenuModel(
            l.range,
            50,
            at,
            ObjectStore.instance,
            inventory,
            notesOnly,
            () => undefined,
            () => undefined,
            t,
            { reshape: (_range, change) => change(), putBack: () => undefined }
          )
        ),
    },
    {
      name: 'every making entry of the menu of a picture laid on the floor',
      make: (l) => {
        const nothing = () => undefined;
        pressMakingOf(
          buildFloorPictureContextMenu(
            l.picture,
            {
              edit: nothing,
              changePicture: nothing,
              setLocked: nothing,
              bringToFront: nothing,
              sendToBack: nothing,
              copy: () => TestBed.inject(FloorPictureService).copy(l.picture),
            },
            { overlap: [], create: notesOnly.menuAt() },
            t
          )
        );
      },
    },
    {
      name: 'copying several things at once',
      make: (l) =>
        pressMakingOf({
          actions: buildMultiSelectionContextMenu([l.note, l.coin], {
            t,
            selectionSignalService: TestBed.inject(SelectionSignalService),
            gridSize: 50,
            mayHandle: (object) => TestBed.inject(RolePermissionService).canHandle(object),
          }),
        }),
    },
    {
      name: 'copying from the inventory',
      make: (l) => {
        const callbacks = new Proxy(
          {},
          {
            get: (_held, key) =>
              key === 'cloneGameObject'
                ? (object: GameCharacter) => copyPartsAlong(object, object.clone())
                : () => undefined,
          }
        ) as Parameters<typeof buildInventoryObjectContextMenu>[2];
        pressMakingOf({ actions: buildInventoryObjectContextMenu(l.piece, inventory, callbacks, t) });
      },
    },
    {
      name: 'copying a character from its sheet',
      make: (l) => {
        const fixture = TestBed.createComponent(GameCharacterSheetComponent);
        fixture.componentInstance.tabletopObject = l.piece;
        fixture.componentInstance.clone();
        fixture.destroy();
      },
    },
    {
      name: 'copying a note from its sheet',
      make: (l) => {
        const fixture = TestBed.createComponent(GameCharacterSheetComponent);
        fixture.componentInstance.tabletopObject = l.note;
        fixture.componentInstance.clone();
        fixture.destroy();
      },
    },
    {
      name: 'copying a die from its sheet',
      make: (l) => {
        const fixture = TestBed.createComponent(DiceSymbolSheetComponent);
        fixture.componentInstance.diceSymbol = l.die;
        fixture.componentInstance.clone();
        fixture.destroy();
      },
    },
    {
      name: 'copying a mask from its sheet',
      make: (l) => {
        const fixture = TestBed.createComponent(GameTableMaskSheetComponent);
        fixture.componentInstance.gameTableMask = l.mask;
        fixture.componentInstance.clone();
        fixture.destroy();
      },
    },
    {
      name: 'gathering loose cards into a stack, as the menu of a card does',
      make: (l) => TestBed.inject(CardGameService).stackUp(l.card, [l.card]),
    },
    {
      name: 'splitting a stack, as its menu does',
      make: (l) => {
        vi.spyOn(TestBed.inject(CardGameService), 'splitSeats').mockReturnValue(2);
        TestBed.inject(CardGameService).split(l.stack);
      },
    },
    {
      name: 'laying a whole hand on the table, as the hand rail does',
      make: (l) => {
        l.card.toHand('me');
        TestBed.inject(CardHandsService).discardHand('me');
      },
    },
    { name: 'an AI making a note', make: () => ai('create_object', { kind: TextNote.aliasName }) },
    {
      name: 'an AI splitting a stack',
      make: (l) => {
        vi.spyOn(TestBed.inject(CardGameService), 'splitSeats').mockReturnValue(2);
        return ai('act_on_object', { kind: CardStack.aliasName, id: l.stack.identifier, action: 'split' });
      },
    },
    {
      name: 'an AI laying its hand on the table',
      make: (l) => {
        l.card.toHand('me');
        return ai('act_on_object', { kind: Card.aliasName, action: 'discard_hand' });
      },
    },
    {
      name: 'an AI copying a coin',
      make: (l) => ai('act_on_object', { kind: Coin.aliasName, id: l.coin.identifier, action: 'copy' }),
    },
    {
      name: 'an AI covering a stretch with masks',
      make: () =>
        ai('act_on_object', {
          kind: GameTableMask.aliasName,
          action: 'tile',
          args: { from: { col: 1, row: 1 }, to: { col: 2, row: 2 } },
        }),
    },
  ];

  /** The ways a player still makes what the room lets a player offered nothing else to make: a character of their own, and a range. */
  const WAYS_KEPT: readonly WayToMake[] = [
    { name: 'laying a range from the create menu', make: () => makeEvery(createEntries('ranges')) },
    {
      name: 'making a character in the character maker',
      make: () => {
        const fixture = TestBed.createComponent(GameCharacterGeneratorComponent);
        fixture.componentInstance.createGameCharacter();
        fixture.destroy();
      },
    },
    { name: 'bringing a character in from a file', make: () => emitXmlLoaded({ xmlElement: written('character') }) },
    {
      name: 'laying a range from a hotbar slot',
      make: (l) =>
        TestBed.inject(HotbarRunnerService).run(hotbarSlot('range', 'LINE'), l.piece, { page: 0, slotIndex: 2 }),
    },
    {
      name: 'an AI making a range',
      make: () => ai('create_object', { kind: RangeArea.aliasName, options: { shape: 'circle' } }),
    },
    {
      name: 'an AI putting a piece on the table',
      make: () =>
        TestBed.inject(AgentPieceTools).handlers['create_piece']({ name: '戦士', col: 1, row: 1 }, { signal }),
    },
  ];

  /** Lays what each way is tried on, with nothing left of the one before. */
  function lay(): Laid {
    clear();
    const table = new GameTable();
    table.name = '地上';
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    const piece = pieceHeldBy('me', '私の駒');
    piece.location.name = 'table';
    const card = Card.create('札', 'front.png', 'back.png');
    const stack = CardStack.create('山札');
    const coin = Coin.create('コイン');
    const die = DiceSymbol.create('ダイス', DiceType.D6, 1);
    const note = TextNote.create('メモ', '本文', 14, 3, 3);
    const block = Terrain.create('岩', 1, 1, 1, 'rock.png', 'rock.png');
    const mask = GameTableMask.create('霧', 5, 5, 100);
    const board = WhiteBoard.create('白板', 4, 3, 1);
    const picture = FloorPicture.create('地図', 'map', 2, 2);
    const range = RangeArea.create('射程', 3, 3, 100);
    for (const thing of [card, stack, coin, die, note, range]) thing.location.name = 'table';
    for (const laid of [block, mask, board, picture]) table.appendChild(laid);
    return { table, piece, card, stack, coin, die, note, board, block, mask, picture, range };
  }

  function clear(): void {
    for (const kind of [...MADE_KINDS, GameTable]) {
      for (const object of ObjectStore.instance.getObjects(kind.aliasName)) object.destroy();
    }
  }

  function thingsNow(): Set<string> {
    return new Set(
      MADE_KINDS.flatMap((kind) => ObjectStore.instance.getObjects(kind.aliasName).map((thing) => thing.identifier))
    );
  }

  /**
   * What each way made, and the ways that made something without asking the one place that answers
   * whether this reader may make it (`RolePermissionService.canMake`).
   */
  async function madeBy(ways: readonly WayToMake[]): Promise<{ made: Record<string, Made>; unasked: string[] }> {
    const made: Record<string, Made> = {};
    const unasked: string[] = [];
    const asked = vi.spyOn(TestBed.inject(RolePermissionService), 'canMake');
    for (const way of ways) {
      const laid = lay();
      read.length = 0;
      asked.mockClear();
      const before = thingsNow();
      try {
        await way.make(laid);
      } catch {
        // A tool refuses by throwing.
      }
      const fresh = [...thingsNow()].filter((identifier) => !before.has(identifier));
      made[way.name] = fresh.length > 0 || read.length > 0 ? 'made' : 'nothing';
      if (made[way.name] === 'made' && asked.mock.calls.length < 1) unasked.push(way.name);
    }
    asked.mockRestore();
    return { made, unasked };
  }

  function each(ways: readonly WayToMake[], made: Made): Record<string, Made> {
    return Object.fromEntries(ways.map((way) => [way.name, made]));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ChatMessageComponent,
        GameCharacterGeneratorComponent,
        GameCharacterSheetComponent,
        DiceSymbolSheetComponent,
        GameTableMaskSheetComponent,
        SheetSaveButtonsComponent,
      ],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    cursor = sitAsPlayerInRoom('me');
    keepPlayersFromMaking(false);
    TestBed.inject(TabletopService);
    TestBed.inject(ImageDropEventHandlerService);
    TestBed.inject(ModelDropEventHandlerService);
    Hotbar.ownerId = 'me';
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    copiesAsFreshOnes();
    document.body.innerHTML = '<div id="app-table-layer"></div>';
    vi.spyOn(document, 'elementFromPoint').mockImplementation(() => document.querySelector('#app-table-layer'));
    const pick = TestBed.inject(TablePickService);
    vi.spyOn(pick, 'landingAt').mockReturnValue(at);
    vi.spyOn(pick, 'pressedAt').mockReturnValue(null);
    TestBed.inject(ModelStorage).add({
      identifier: modelId,
      name: 'statue.glb',
      type: 'model/gltf-binary',
      blob: new Blob([new Uint8Array([1])]),
      url: '',
    });
    const serializer = ObjectSerializer.instance;
    const parse = serializer.parseXml.bind(serializer);
    vi.spyOn(serializer, 'parseXml').mockImplementation((xml) => {
      if (!(xml instanceof Element) || !xml.hasAttribute(BROUGHT_IN)) return parse(xml);
      read.push(xml.tagName);
      return null;
    });
  });

  afterEach(() => {
    keepPlayersFromMaking(false);
    keepPlayersToOwnPieces(false);
    clear();
    TestBed.inject(ModelStorage).delete(modelId);
    for (const hotbar of ObjectStore.instance.getObjects(Hotbar)) hotbar.destroy();
    read.length = 0;
    document.body.innerHTML = '';
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('makes nothing any way for a player, where the room offers players nothing to make', async () => {
    keepPlayersFromMaking(true);

    const { made } = await madeBy(WAYS_TO_MAKE);

    expect(made).toEqual(each(WAYS_TO_MAKE, 'nothing'));
  });

  it('makes things every way for a player where the room lets players make them, each asking first', async () => {
    const { made, unasked } = await madeBy(WAYS_TO_MAKE);

    expect(made).toEqual(each(WAYS_TO_MAKE, 'made'));
    expect(unasked).toEqual([]);
  });

  it('makes things every way for the game master, where the room offers players nothing to make', async () => {
    keepPlayersFromMaking(true);
    cursor.role = PeerRole.GameMaster;

    const { made } = await madeBy(WAYS_TO_MAKE);

    expect(made).toEqual(each(WAYS_TO_MAKE, 'made'));
  });

  it('still lets a player bring in a character of their own and lay a range, where the room offers nothing else', async () => {
    keepPlayersFromMaking(true);

    const { made } = await madeBy(WAYS_KEPT);

    expect(made).toEqual(each(WAYS_KEPT, 'made'));
  });

  it('tells an AI kept from laying a stack of cards that it may not, rather than that there was nothing to lay', async () => {
    keepPlayersFromMaking(true);
    const l = lay();
    vi.spyOn(TestBed.inject(CardGameService), 'splitSeats').mockReturnValue(2);
    l.card.toHand('me');
    const refusedAs = async (run: () => unknown) => {
      try {
        await run();
        return null;
      } catch (error) {
        return error instanceof AgentToolError ? error.code : error;
      }
    };

    expect(
      await refusedAs(() => ai('act_on_object', { kind: CardStack.aliasName, id: l.stack.identifier, action: 'split' }))
    ).toBe('not_allowed');
    expect(await refusedAs(() => ai('act_on_object', { kind: Card.aliasName, action: 'discard_hand' }))).toBe(
      'not_allowed'
    );
  });

  it('keeps a player from what the menus offer for making things but the ranges, stacks of cards included, and from the copy buttons of a sheet', () => {
    const permission = TestBed.inject(RolePermissionService);
    const copies = () => {
      const fixture = TestBed.createComponent(SheetSaveButtonsComponent);
      fixture.detectChanges();
      const shown = (fixture.nativeElement as HTMLElement).textContent?.includes('content_copy');
      fixture.destroy();
      return shown;
    };
    const ruler = TestBed.inject(RulerService);

    const offered = () =>
      TestBed.inject(CreateObjectMenuService)
        .entries()
        .map((entry) => entry.id);
    const stackEntries = ['feature.card.contextMenu.createStack', 'feature.cardStack.contextMenu.splitByPeers'];
    const stacksOffered = () => {
      const l = lay();
      return [...shownFrom({ actions: cardMenuOf(l) }), ...shownFrom({ actions: stackMenuOf(l) })]
        .map((entry) => entry.name)
        .filter((name) => stackEntries.includes(name));
    };

    expect([permission.menuSeat().makes, copies(), ruler.mayLeave()]).toEqual([true, true, true]);
    expect(offered()).toEqual(expect.arrayContaining(['character', 'note', ...RANGE_ENTRIES]));
    expect(stacksOffered()).toEqual(stackEntries);
    keepPlayersFromMaking(true);
    expect([permission.menuSeat().makes, copies(), ruler.mayLeave()]).toEqual([true, false, false]);
    expect(offered()).toEqual(RANGE_ENTRIES);
    expect(stacksOffered()).toEqual([]);
  });
});

describe('what a range or a light may be made to follow, where the room keeps a player to their own pieces', () => {
  const made: { destroy(): void }[] = [];
  let pieces: { own: GameCharacter; everyones: GameCharacter; anothers: GameCharacter };
  let table: GameTable;

  function onTable<T extends { destroy(): void; location: { name: string } }>(thing: T): T {
    thing.location.name = 'table';
    made.push(thing);
    return thing;
  }

  /** The names of the pieces a way offers to follow, or lets a thing follow, of those laid. */
  function followable(names: readonly string[]): string[] {
    return Object.values(pieces)
      .map((piece) => piece.name)
      .filter((name) => names.includes(name));
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RangeDockingCharacterComponent, LightSourceComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    sitAsPlayerInRoom('me');
    table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    made.push(table);
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    pieces = {
      own: onTable(pieceHeldBy('me', '自分の駒')),
      everyones: onTable(pieceHeldBy('', 'みんなの駒')),
      anothers: onTable(pieceHeldBy('someone', 'よその駒')),
    };
    keepPlayersToOwnPieces(true);
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    for (const thing of made.splice(0).reverse()) thing.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('offers only the pieces the player may handle to dock a range to', () => {
    const fixture = TestBed.createComponent(RangeDockingCharacterComponent);

    const offered = fixture.componentInstance.gameCharacters().map((piece) => piece.name);
    fixture.destroy();

    expect(followable(offered)).toEqual(['自分の駒', 'みんなの駒']);
  });

  it('offers only the pieces the player may handle for a light to follow', () => {
    const light = onTable(LightSource.create('松明'));
    table.appendChild(light);
    const fixture = TestBed.createComponent(LightSourceComponent);
    fixture.componentRef.setInput('lightSource', light);
    fixture.detectChanges();
    vi.spyOn(TestBed.inject(PieceContextMenuService), 'openForSelection').mockReturnValue(false);
    const open = vi.spyOn(TestBed.inject(PieceContextMenuService), 'openPieceMenu').mockImplementation(() => undefined);
    TestBed.inject(PointerDeviceService).primeForContextMenu(240, 180);

    fixture.componentInstance.onContextMenu(new Event('contextmenu', { cancelable: true }));
    const offered = open.mock.calls[0][1].actions.flatMap((entry) => entry.subActions ?? []).map((entry) => entry.name);
    fixture.destroy();

    expect(followable(offered)).toEqual(['自分の駒', 'みんなの駒']);
  });

  it('lets an AI make a range or a light follow only the pieces the player may handle', async () => {
    const kinds = TestBed.inject(AgentKindTools).handlers;
    const range = onTable(RangeArea.create('射程', 3, 3, 100));
    range.type = 'CIRCLE';
    const light = onTable(LightSource.create('松明'));
    table.appendChild(light);
    const followedBy = async (piece: GameCharacter): Promise<string[]> => {
      const ways = [
        () =>
          kinds['change_object'](
            { kind: RangeArea.aliasName, id: range.identifier, fields: { follow: piece.identifier } },
            { signal }
          ),
        () =>
          kinds['change_object'](
            { kind: LightSource.aliasName, id: light.identifier, fields: { following: piece.identifier } },
            { signal }
          ),
        () =>
          TestBed.inject(AgentGmTools).handlers['place_range'](
            { shape: 'circle', follow: piece.identifier },
            { signal }
          ),
      ];
      const followed: string[] = [];
      for (const [index, way] of ways.entries()) {
        try {
          await way();
          followed.push(String(index));
        } catch {
          // A tool refuses by throwing.
        }
      }
      return followed;
    };

    expect(await followedBy(pieces.own)).toEqual(['0', '1', '2']);
    expect(await followedBy(pieces.everyones)).toEqual(['0', '1', '2']);
    expect(await followedBy(pieces.anothers)).toEqual([]);
    for (const placed of ObjectStore.instance.getObjects(RangeArea)) if (placed !== range) placed.destroy();
  });
});
