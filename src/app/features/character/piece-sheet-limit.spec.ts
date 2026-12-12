import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PieceResetService } from '@axe/application/character/piece-reset.service';
import { ResourceSliderService } from '@axe/application/character/resource-slider.service';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { CharacterDiceService } from '@axe/application/dice/character-dice.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { heldDiceOf, storeHeldDie } from '@axe/domain/character/character-dice';
import { GameCharacter } from '@axe/domain/character/game-character';
import { resourceElementsOf } from '@axe/domain/character/resource-catalog';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { wearsStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { DataElement, DataElementAttribute } from '@axe/domain/data/data-element';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { Config } from '@axe/domain/peer/config';
import { limitSubjectOf } from '@axe/domain/peer/limit-subject';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RangeArea } from '@axe/domain/tabletop/range';
import { writtenSeat } from '@axe/domain/tabletop/ride/ride-rules';
import { BuffManagerPanelComponent } from '@axe/features/buff/buff-manager-panel/buff-manager-panel.component';
import { CharacterMemoComponent } from '@axe/features/character/character-memo/character-memo.component';
import { GameCharacterBuffViewComponent } from '@axe/features/character/game-character-buff-view/game-character-buff-view.component';
import { GameCharacterSettingsTabComponent } from '@axe/features/character/game-character-sheet/game-character-settings-tab.component';
import { GameCharacterSheetComponent } from '@axe/features/character/game-character-sheet/game-character-sheet.component';
import { GameDataElementBuffComponent } from '@axe/features/character/game-data-element-buff/game-data-element-buff.component';
import { RemoteControllerComponent } from '@axe/features/controller/remote-controller/remote-controller.component';
import { DataElementEditService } from '@axe/features/data-element/game-data-element/data-element-edit.service';
import { GameDataElementComponent } from '@axe/features/data-element/game-data-element/game-data-element.component';
import { GameObjectInventoryComponent } from '@axe/features/inventory/game-object-inventory/game-object-inventory.component';
import { buildInventoryObjectContextMenu } from '@axe/features/inventory/game-object-inventory/game-object-inventory-context-menu';
import { InventoryObjectDrag } from '@axe/features/inventory/game-object-inventory/inventory-object-drag';
import { InventoryRoundService } from '@axe/features/inventory/inventory-round.service';
import { OverviewPanelComponent } from '@axe/features/inventory/overview-panel/overview-panel.component';
import { CreateObjectMenu } from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { buildRangeContextMenuModel } from '@axe/features/tabletop/range/range-context-menu';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** One way a sheet, a list or a tool writes a piece: what sets it off, and whether it went ahead with the piece. */
interface WayToWrite {
  readonly name: string;
  readonly write: (piece: GameCharacter) => boolean | Promise<boolean>;
}

/** Whether each way went ahead with the piece. */
type Written = Record<string, boolean>;

describe('every way a sheet, a list or a tool writes a piece, where the room keeps a player to their own pieces', () => {
  const made: { destroy(): void }[] = [];
  const t = (key: string) => key;

  const permissions = () => TestBed.inject(RolePermissionService);

  function piece(owner: string, isNpc = false): GameCharacter {
    const held = pieceHeldBy(owner);
    held.isNpc = isNpc;
    held.location.name = 'table';
    made.push(held);
    return held;
  }

  /** A component standing on its own for one way, taken down once the way has answered. */
  function standing<T>(kind: Type<T>): { fixture: ComponentFixture<T>; component: T } {
    const fixture = TestBed.createComponent(kind);
    made.push({ destroy: () => fixture.destroy() });
    return { fixture, component: fixture.componentInstance };
  }

  /** A resource on the piece's sheet, which a piece made for a room carries. */
  function resourceOf(held: GameCharacter): DataElement {
    return resourceElementsOf(held)[0];
  }

  /** A buff the piece wears. */
  function buffOf(held: GameCharacter): DataElement {
    held.addBuffDataElement();
    return held.buffs.append('鼓舞', 1, '0')!;
  }

  /** A palette the piece keeps, as a piece keeps its chat palette. */
  function paletteOf(held: GameCharacter): ChatPalette {
    const palette = new ChatPalette();
    palette.initialize();
    held.appendChild(palette);
    return palette;
  }

  /** What a menu offers once the menu service opens it, which keeps only what it opened with. */
  function menuOpenedWith(actions: ContextMenuAction[]): ContextMenuAction[] {
    const shown = { position: { x: 0, y: 0 }, actions: [] as ContextMenuAction[] };
    const place = {
      length: 0,
      injector: {},
      createComponent: () => ({ injector: { get: () => shown }, onDestroy: () => undefined }),
    };
    (TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }).openComponent(
      class {},
      { x: 0, y: 0 },
      actions,
      [],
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
    return shown.actions;
  }

  /** The inventory panel, standing on its own for one way. */
  function inventory(): GameObjectInventoryComponent {
    return standing(GameObjectInventoryComponent).component;
  }

  /**
   * Every way a sheet, a list or a tool writes a piece: its sheet, its settings, a row and a buff of
   * its sheet, its buffs and memo, putting a value back to its default, its palette, a state ticked
   * for it, its resources' sliders, the effects on its picture, a reset, a part taken off it, the dice
   * it keeps; in the inventory a value of its row, the picks moved, its folder, a drag of its row, its
   * row's menu and its turn given from there; a value in its detail and in the remote controller's
   * list, a buff of it picked in the buff manager, and the menu of a range following it. A way added
   * to write a piece from a sheet, a list or a tool belongs here.
   */
  const WAYS_OF_WRITING: readonly WayToWrite[] = [
    {
      name: 'its sheet',
      write: (held) => {
        const { component } = standing(GameCharacterSheetComponent);
        component.tabletopObject = held;
        return !component.isReadOnly();
      },
    },
    {
      name: 'its settings',
      write: (held) => {
        const { fixture, component } = standing(GameCharacterSettingsTabComponent);
        fixture.componentRef.setInput('character', held);
        return !component.isReadOnly();
      },
    },
    {
      name: 'a row of its sheet',
      write: (held) => {
        const { fixture, component } = standing(GameDataElementComponent);
        fixture.componentRef.setInput('gameDataElement', resourceOf(held));
        return !component.isReadOnly();
      },
    },
    {
      name: 'a buff on its sheet',
      write: (held) => {
        const { fixture, component } = standing(GameDataElementBuffComponent);
        fixture.componentRef.setInput('gameDataElement', buffOf(held));
        return !component.isReadOnly();
      },
    },
    {
      name: 'a buff added in its buff panel',
      write: (held) => {
        const { component } = standing(GameCharacterBuffViewComponent);
        component.character.set(held);
        component.addBuff();
        return held.buffs.find('feature.character.buff.defaultName') != null;
      },
    },
    {
      name: 'its memo',
      write: (held) => {
        const { component } = standing(CharacterMemoComponent);
        component.target.set(held);
        (component as unknown as { write(text: string): void }).write('合言葉');
        return held.note === '合言葉';
      },
    },
    {
      name: 'a value put back to its default',
      write: (held) => TestBed.inject(DataElementEditService).backToDefault(resourceOf(held)),
    },
    {
      name: 'its palette',
      write: (held) => TestBed.inject(ChatPaletteWriteService).writeLines(paletteOf(held), '2d6 攻撃'),
    },
    {
      name: 'a state ticked for it',
      write: (held) => {
        TestBed.inject(StatusAilmentService).toggle(held, newStatusAilment('毒'), true);
        return wearsStatusAilment(held, '毒');
      },
    },
    {
      name: 'its resources’ sliders',
      write: (held) => {
        TestBed.inject(ResourceSliderService).setAll(held, true);
        return resourceOf(held).getAttribute(DataElementAttribute.RESOURCE_SLIDER) === 'true';
      },
    },
    {
      name: 'the effects on its picture',
      write: (held) => {
        TestBed.inject(PictureEffectService).applyPreset(held, 'poison');
        return (held.pictureEffects ?? '') !== '';
      },
    },
    {
      name: 'a reset of it',
      write: (held) => {
        buffOf(held);
        const count = TestBed.inject(PieceResetService).run(
          [held],
          { rule: { kind: 'all' }, values: false },
          () => null
        );
        return (count?.buffs ?? 0) > 0;
      },
    },
    {
      name: 'a part taken off it',
      write: (held) => {
        const part = piece(held.owner, held.isNpc);
        part.ridingOn = held.identifier;
        part.rideSeat = writtenSeat('part');
        return TestBed.inject(PiecePartsService).detach(part);
      },
    },
    {
      name: 'the dice it keeps laid out',
      write: (held) => {
        storeHeldDie(held, { name: '攻撃ダイス', count: 1, faces: [{ label: '1', imageIdentifier: '' }] });
        const laid = TestBed.inject(CharacterDiceService).deploy(held);
        for (const die of laid) die.destroy();
        return laid.length > 0 && heldDiceOf(held).length < 1;
      },
    },
    {
      name: 'a value of its row in the inventory',
      write: (held) => {
        (inventory() as unknown as { writeField(e: DataElement, f: 'currentValue', v: number): void }).writeField(
          resourceOf(held),
          'currentValue',
          1
        );
        return Number(resourceOf(held).currentValue) === 1;
      },
    },
    {
      name: 'the inventory’s picks moved',
      write: (held) => {
        const panel = inventory();
        panel.multi.toggle();
        panel.multi.pick([held.identifier]);
        panel.multi.move('common');
        const moved = held.location.name === 'common';
        held.setLocation('table');
        return moved;
      },
    },
    {
      name: 'its folder in the inventory',
      write: (held) => {
        inventory().folders.setFolderOf([held.identifier], '前衛');
        return held.folderName === '前衛';
      },
    },
    {
      name: 'a drag of its row in the inventory',
      write: (held) => (inventory() as unknown as { drag: InventoryObjectDrag }).drag.canDrag(held),
    },
    {
      name: 'its row’s menu in the inventory',
      write: (held) =>
        menuOpenedWith(
          buildInventoryObjectContextMenu(
            held,
            TestBed.inject(GameObjectInventoryService),
            {
              showDetail: () => undefined,
              showChatPalette: () => undefined,
              showRemoteController: () => undefined,
              focusOnTable: () => undefined,
              cloneGameObject: () => undefined,
              deleteGameObject: () => undefined,
              setFolder: () => undefined,
              createFolder: () => undefined,
              setStealth: () => undefined,
              holdTurn: () => undefined,
              interruptTurn: () => undefined,
            },
            t
          )
        ).some((entry) => entry.name === 'feature.tabletop.contextMenu.copy'),
    },
    {
      name: 'its turn given from the inventory',
      write: (held) => TestBed.inject(InventoryRoundService).mayGiveTurnTo(held.identifier),
    },
    {
      name: 'a value in its detail',
      write: (held) => {
        const { component } = standing(OverviewPanelComponent);
        component.tabletopObject = held;
        (component as unknown as { writeField(e: DataElement, f: 'currentValue', v: number): void }).writeField(
          resourceOf(held),
          'currentValue',
          2
        );
        return Number(resourceOf(held).currentValue) === 2;
      },
    },
    {
      name: 'a value of its row in the remote controller',
      write: (held) => {
        const { component } = standing(RemoteControllerComponent);
        (component as unknown as { writeField(e: DataElement, f: 'currentValue', v: number): void }).writeField(
          resourceOf(held),
          'currentValue',
          3
        );
        return Number(resourceOf(held).currentValue) === 3;
      },
    },
    {
      name: 'a buff of it picked in the buff manager',
      write: (held) => {
        const buff = buffOf(held);
        const { component } = standing(BuffManagerPanelComponent);
        (component as unknown as { selected: { set(identifier: string): void } }).selected.set(buff.identifier);
        component.setName('改名');
        return buff.name === '改名';
      },
    },
    {
      name: 'the menu of a range following it',
      write: (held) => {
        const range = RangeArea.create('射程', 3, 3, 50);
        made.push(range);
        range.followingCharacterIdentifier = held.identifier;
        const model = buildRangeContextMenuModel(
          range,
          50,
          { x: 0, y: 0, z: 0 },
          ObjectStore.instance,
          TestBed.inject(GameObjectInventoryService),
          { menuAt: () => [] } as unknown as CreateObjectMenu,
          () => undefined,
          () => undefined,
          t,
          { reshape: (_range, change) => change(), putBack: () => undefined }
        );
        return menuOpenedWith(model.actions).some((entry) => entry.name === 'feature.tabletop.contextMenu.rangeEdit');
      },
    },
  ];

  /**
   * Whether each way went ahead with the piece, and the ways that went ahead without asking the one
   * place that answers whether the reader may handle it (`RolePermissionService.canHandle`) of the
   * piece, or of anything that answers as it, a row of its sheet, its palette, a part of it or a range
   * following it.
   */
  async function writtenBy(held: GameCharacter): Promise<{ written: Written; unasked: string[] }> {
    const written: Written = {};
    const unasked: string[] = [];
    const asked: unknown[] = [];
    const ask = permissions().canHandle.bind(permissions());
    const spy = vi.spyOn(permissions(), 'canHandle').mockImplementation((object: unknown) => {
      const subject = limitSubjectOf(object);
      asked.push(subject.kind === 'piece' ? subject.piece : object);
      return ask(object);
    });
    for (const way of WAYS_OF_WRITING) {
      asked.length = 0;
      written[way.name] = await way.write(held);
      if (written[way.name] && !asked.includes(held)) unasked.push(way.name);
    }
    spy.mockRestore();
    return { written, unasked };
  }

  function each(written: boolean): Written {
    return Object.fromEntries(WAYS_OF_WRITING.map((way) => [way.name, written]));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: (key: string) => key }],
    });
    made.push(sitAsPlayerInRoom('me'));
    Config.forget();
    vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(undefined as never);
  });

  afterEach(() => {
    keepPlayersToOwnPieces(false);
    for (const object of made.splice(0).reverse()) object.destroy();
    for (const die of ObjectStore.instance.getObjects<DiceSymbol>(DiceSymbol)) die.destroy();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('writes another’s piece no way, nor one of the game master’s that nobody holds', async () => {
    keepPlayersToOwnPieces(true);

    const theirs = await writtenBy(piece('someone'));
    const masters = await writtenBy(piece('', true));

    expect(theirs.written).toEqual(each(false));
    expect(masters.written).toEqual(each(false));
  });

  it('writes every way the reader’s own piece and one everyone may use', async () => {
    keepPlayersToOwnPieces(true);

    const own = await writtenBy(piece('me'));
    const everyones = await writtenBy(piece(''));

    expect(own.written).toEqual(each(true));
    expect(everyones.written).toEqual(each(true));
  });

  it('writes anyone’s piece every way where the room keeps nobody back, each asking first', async () => {
    keepPlayersToOwnPieces(false);

    const { written, unasked } = await writtenBy(piece('someone'));

    expect(written).toEqual(each(true));
    expect(unasked).toEqual([]);
  });

  it('renames and takes away no folder of the inventory that holds another’s piece', async () => {
    keepPlayersToOwnPieces(true);
    const mine = piece('me');
    const theirs = piece('someone');
    mine.folderName = '前衛';
    theirs.folderName = '後衛';
    const panel = inventory();
    panel.selectTab.set('common');

    expect([panel.folders.mayChangeFolder('前衛'), panel.folders.mayChangeFolder('後衛')]).toEqual([true, false]);
    expect(panel.folders.renameFolder('後衛', '遊撃')).toBe(false);
    await panel.folders.deleteFolder('後衛');
    expect(panel.folders.renameFolder('前衛', '遊撃')).toBe(true);

    expect([mine.folderName, theirs.folderName]).toEqual(['遊撃', '後衛']);
  });

  it('turns a sheet open on a piece read-only as the room comes to keep the player from it, and back', () => {
    const held = piece('someone');
    const { fixture, component } = standing(GameCharacterSettingsTabComponent);
    fixture.componentRef.setInput('character', held);
    const row = standing(GameDataElementComponent);
    row.fixture.componentRef.setInput('gameDataElement', resourceOf(held));

    expect([component.isReadOnly(), row.component.isReadOnly()]).toEqual([false, false]);
    keepPlayersToOwnPieces(true);
    expect([component.isReadOnly(), row.component.isReadOnly()]).toEqual([true, true]);
    keepPlayersToOwnPieces(false);
    expect([component.isReadOnly(), row.component.isReadOnly()]).toEqual([false, false]);
  });
});
