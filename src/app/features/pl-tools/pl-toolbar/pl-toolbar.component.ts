import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { getRangeMenuItems, getSolidRangeMenuItems } from '@axe/application/tabletop/tabletop-action-helpers';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WIDGET_PL_TOOLBAR } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isOwnedByUser } from '@axe/domain/character/owned-characters';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { SolidKind } from '@axe/domain/tabletop/solid/solid-kind';
import type { MenuEntryView } from '@axe/features/menu/menu-command.service';
import { ToolbarRow } from '@axe/features/menu/toolbar-row';
import { ToolbarSwitchesComponent } from '@axe/features/menu/toolbar-switches.component';
import { ChatPaletteShowService } from '@axe/features/panels/chat-palette-show.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { UiButtonGuideComponent } from '@axe/ui/components/button-guide/button-guide.component';
import { UiIconButtonComponent } from '@axe/ui/components/icon-button/icon-button.component';
import { UiToolbarScenesComponent } from '@axe/ui/components/toolbar-scenes/toolbar-scenes.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { HangToRoomDirective } from '@axe/ui/directives/hang-to-room.directive';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { TableBoundDirective } from '@axe/ui/directives/table-bound.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { turnIndicatorSignal } from '@axe/ui/turn/turn-indicator.signal';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'pl-toolbar',
  templateUrl: './pl-toolbar.component.html',
  imports: [
    KeyPressDirective,
    DraggableDirective,
    HangToRoomDirective,
    TableBoundDirective,
    ToolDockDirective,
    TableToolDirective,
    SafePipe,
    TranslocoModule,
    UiButtonGuideComponent,
    UiIconButtonComponent,
    UiToolbarScenesComponent,
    TextTooltipDirective,
    ToolbarSwitchesComponent,
  ],
})
export class PlToolbarComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  private readonly panelService = inject(PanelService);
  private readonly piecePlace = inject(PiecePlaceService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly paletteShow = inject(ChatPaletteShowService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly tabletopAction = inject(TabletopActionService);
  protected readonly active = inject(ActiveCharacterService);
  private readonly firstPerson = inject(FirstPersonService);

  /** Which tools stand on the bar, how they are written and pressed, and where the bar stands. */
  protected readonly row = new ToolbarRow(
    'plToolbar',
    WIDGET_PL_TOOLBAR,
    () => this.barRef()?.nativeElement,
    () => this.toolDock()
  );

  protected readonly firstPersonOpen = signal(false);

  protected readonly firstPersonSeats = this.firstPerson.seats;

  protected readonly firstPersonForced = computed(() => this.firstPerson.forced());

  protected readonly firstPersonLeaves = computed(() => this.firstPerson.showing() && !this.firstPersonForced());

  protected readonly firstPersonDisabled = computed(
    () => this.firstPersonForced() || (!this.firstPersonLeaves() && this.firstPersonSeats().length < 1)
  );

  protected readonly firstPersonLabelKey = computed(() => {
    if (this.firstPersonForced()) return 'feature.firstPerson.sharedByGm';
    if (this.firstPersonLeaves()) return 'feature.firstPerson.enter';
    const seats = this.firstPersonSeats().length;
    if (seats < 1) return 'feature.firstPerson.noSeat';
    return seats > 1 ? 'feature.firstPerson.chooseSeat' : 'feature.firstPerson.enter';
  });

  /**
   * The first-person entry as its button draws it: named by whether there is a view to leave or a
   * piece to take one from, and its tool in hand while this seat looks out of a piece.
   */
  protected firstPersonEntry(entry: MenuEntryView): MenuEntryView {
    return { ...entry, labelKey: this.firstPersonLabelKey(), markOn: this.firstPersonLeaves() };
  }

  protected toggleFirstPerson(): void {
    if (this.firstPersonForced()) return;
    if (this.firstPersonLeaves()) {
      this.firstPersonOpen.set(false);
      this.firstPerson.exitSeat();
      return;
    }

    const seats = this.firstPersonSeats();
    if (seats.length < 1) return;
    if (seats.length === 1) {
      this.firstPersonOpen.set(false);
      this.firstPerson.enterSeat(seats[0].identifier);
      return;
    }

    this.firstPersonOpen.update((open) => !open);
  }

  protected enterFirstPerson(identifier: string): void {
    this.firstPersonOpen.set(false);
    this.firstPerson.enterSeat(identifier);
  }

  protected readonly rangeMenuItems = getRangeMenuItems();
  /** The ranges standing up off the table the toolbar offers, after the flat ones. */
  protected readonly solidRangeMenuItems = getSolidRangeMenuItems();
  protected readonly rangeOpen = signal(false);

  private readonly folds = inject(ToolbarFoldService);

  /** Whether this seat draws the resource bars and the buffs over the pieces, switched from here. */
  protected readonly overlay = inject(PieceOverlayPreferenceService);

  /** Whether the bar is folded down to its title. */
  protected readonly folded = computed(() => this.folds.isFolded('pl'));

  /** The bar's fold, as the docking code folds the bar away by to make room for a panel at its edge. */
  protected readonly dockFold = this.folds.dockFoldOf('pl');

  /** Whether the name of every button is written out beside the bar. */
  protected readonly guide = inject(ButtonGuideService);

  /** Folds the bar down to its title, or opens it again; what was open in it closes with it. */
  protected toggleFold(): void {
    this.rangeOpen.set(false);
    this.firstPersonOpen.set(false);
    this.folds.toggle('pl');
  }

  private readonly barRef = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly toolDock = viewChild(ToolDockDirective);

  readonly isPlayer = computed(() => {
    this.objectChange.trackMyCursor();
    return PeerCursor.myRole === PeerRole.Player;
  });

  private readonly widgets = inject(WidgetVisibilityService);

  /** Drawn for a player who has not hidden it from the widget menu. */
  protected readonly shown = computed(() => this.isPlayer() && this.widgets.plToolbar());

  readonly activeCharacter = computed<GameCharacter | null>(() => {
    const identifier = this.active.identifier();
    if (!identifier) return null;
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.versionOf(identifier)();
    this.objectChange.trackMyCursor();
    const character = this.objectStore.get(identifier);
    if (!(character instanceof GameCharacter)) return null;
    return isOwnedByUser(character, PeerCursor.myCursor?.userId ?? '') ? character : null;
  });

  readonly turnIndicator = turnIndicatorSignal();

  private readonly tableFocus = inject(TableFocusService);

  /** The piece whose turn it is, where the bar names it: one this reader can see on the table. */
  protected readonly turnPiece = computed<GameCharacter | null>(() => {
    if (!this.turnIndicator()?.name) return null;
    const piece = this.objectStore.get(this.turnOrder.currentIdentifier);
    return piece instanceof GameCharacter ? piece : null;
  });

  /** Whether the piece whose turn it is is this player's own, whose turn they may hand on themselves. */
  protected readonly ownTurn = computed<boolean>(() => {
    const piece = this.turnPiece();
    if (!piece) return false;
    this.objectChange.versionOf(piece.identifier)();
    this.objectChange.trackMyCursor();
    return isOwnedByUser(piece, PeerCursor.myCursor?.userId ?? '');
  });

  /**
   * Whether ending this player's turn hands it on to nobody, as where a side moves freely through
   * its phase and chooses who goes next: the button then says it ends the turn, not that it goes on.
   */
  protected readonly endsOnly = computed<boolean>(() => {
    this.objectChange.versionOf('Config')();
    return this.turnOrder.turnOrderMode === 'faction' && this.turnOrder.factionPhaseMode === 'free';
  });

  /** The piece whose turn it is, while it stands on the table for the view to go to. */
  protected readonly turnPieceOnTable = computed<GameCharacter | null>(() => {
    const piece = this.turnPiece();
    if (!piece) return null;
    this.objectChange.versionOf(piece.identifier)();
    return piece.isVisibleOnTable ? piece : null;
  });

  /** Glides the view over to the piece whose turn it is, where it stands on the table. */
  protected focusTurnPiece(): void {
    const piece = this.turnPieceOnTable();
    if (piece) this.tableFocus.focusOn(piece);
  }

  /**
   * Ends this player's own piece's turn: handed on as the round's next press does, except where a
   * side moves freely through its phase and chooses who goes next.
   */
  protected passTurn(): void {
    if (this.ownTurn()) this.turnOrder.endTurn();
  }

  protected activeImageUrl(): string {
    return this.activeCharacter()?.imageFile?.url ?? '';
  }

  protected openActiveChatPalette(): void {
    const character = this.activeCharacter();
    if (character) this.paletteShow.show(character);
  }

  protected toggleRangeMenu(): void {
    if (!this.activeCharacter()) {
      this.rangeOpen.set(false);
      this.openOwnedCharacterList();
      return;
    }
    this.rangeOpen.update((open) => !open);
  }

  protected createRange(typeName: string, kind: SolidKind = ''): void {
    const character = this.activeCharacter();
    this.rangeOpen.set(false);
    if (!character) return;
    const range = this.tabletopAction.createSolidRangeArea(this.piecePlace.floorCornerOf(character), typeName, kind);
    range.followingCharacterIdentifier = character.identifier;
    this.piecePlace.follow(range);
    SoundEffect.play(PresetSound.dicePut);
  }

  protected openOwnedCharacterList(): void {
    this.roomPanels.open('ownedCharacters');
  }
}
