import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  type Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { creatureTypeKey, CreatureTypesService } from '@axe/application/adventure/creature-types.service';
import { PieceGaugeNamesService } from '@axe/application/character/piece-gauge-names.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PartyService } from '@axe/application/party/party.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { PieceQuickActionsService } from '@axe/application/tabletop/piece-quick-actions.service';
import { RoomSettingWriteService } from '@axe/application/tabletop/room-setting-write.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { SideOrderService } from '@axe/application/turn/side-order.service';
import { type TurnAim, TurnAimService } from '@axe/application/turn/turn-aim.service';
import { TurnLineService } from '@axe/application/turn/turn-line.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import {
  type ContextMenuAction,
  type ContextMenuPoint,
  ContextMenuSeparator,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { RoomSettingsViewService } from '@axe/application/ui/room-settings-view.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { WIDGET_TURN_BAR } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { isHtmlElement } from '@axe/core/util/dom-node';
import { sameEntries, sameFields } from '@axe/core/util/same-fields';
import { sameList } from '@axe/core/util/same-list';
import { toBuffBadges } from '@axe/domain/character/buff-badge';
import { rosterGaugesOf } from '@axe/domain/character/character-roster';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { HIDDEN_GAUGE_STRIPES, initialOf, isGaugeSpent } from '@axe/domain/character/piece-gauge';
import { creatureCoinUrl } from '@axe/domain/media/creature-coins';
import { Config } from '@axe/domain/peer/config';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import type { TurnInLine } from '@axe/domain/tabletop/turn-queue';
import { isTurnUnderWay } from '@axe/domain/tabletop/turn-roster';
import { type SideMove, type SideMoves, sideMovesOf } from '@axe/domain/tabletop/turn-side';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import {
  faceCoinOf,
  faceCoinSizeOf,
  faceGroundOf,
  faceSizeOf,
  frameColourOf,
  NOW_COLOUR,
  PLAIN_COLOUR,
  sideNameClampOf,
  turnBarLookOf,
  type TurnCard,
  type TurnMark,
} from '@axe/features/widgets/turn-bar/turn-bar-card';
import {
  buildTurnBarFaceMenu,
  buildTurnBarRoundMenu,
  buildTurnBarSideMenu,
  type FaceMenuDoes,
  type FaceTurn,
} from '@axe/features/widgets/turn-bar/turn-bar-context-menu';
import { TurnDueComponent } from '@axe/ui/components/turn-due/turn-due.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { FacePictureDirective } from '@axe/ui/directives/face-picture.directive';
import { FadedEndsDirective } from '@axe/ui/directives/faded-ends.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { type DockToolHead, ToolDockDirective, withDockEntries } from '@axe/ui/directives/tool-dock.directive';
import { topMiddleFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { type FloorMarkLayer, layFloorMarks } from '@axe/ui/tabletop/floor-marks';
import { Z_POINTER_PEEK } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/** How far down the table it first stands, below the toolbar at its top. */
const TOP_PX = 62;
/** How wide what is told of a face is drawn, and how far it keeps from the face and the edge of the table. */
const PEEK_WIDTH_PX = 216;
const PEEK_GAP_PX = 8;
/** How much of the line is left to be seen past a face it is slid to, clear of its fading end. */
const AIMED_GAP_PX = 36;
/** How long faces take to close up, and to come in anew. */
const SLIDE_MS = 280;
const COME_IN_MS = 200;
/** How far over the ground the ring about the piece a face points at lies, how wide, and how far out. */
const RING_LIFT = 5;
const RING_PX = 6;
const RING_AT = 1.3;

/** A skull, written as a letter rather than as a picture of one. */
const SKULL = '\u2620\ufe0e';

/** A turn as it is drawn. */
interface FaceInLine extends TurnInLine {
  /** What tells it from every other in the line, which of one unseen says nothing of who it is. */
  readonly key: string;
  readonly card: TurnCard | null;
  readonly companions: readonly GameCharacter[];
  readonly isHeld: boolean;
  /** Whether it has had its turn in the round under way. */
  readonly isDone: boolean;
  readonly aim: TurnAim | null;
  /** The parts listed right after the body this is the face of, each as it stands in the body's turn. */
  readonly parts: readonly FaceInLine[];
  /** The name of the body whose turn this part acts in, where it is a face of one listed along its body. */
  readonly partOf: string | null;
}

/** The heading of a side's phase, as it is drawn. */
interface SideHeading {
  readonly kind: 'side';
  readonly key: string;
  readonly side: string;
  readonly name: string;
  readonly color: string;
}

type Entry = FaceInLine | { readonly kind: 'round'; readonly key: string; readonly round: number } | SideHeading;

const UNSEEN_KEY = 'unseen';

/** Where what is told of a face stands, and whether that is its foot rather than its top. */
interface PeekPlace {
  readonly identifier: string;
  readonly left: number;
  readonly top: number;
  readonly isAbove: boolean;
  /** Whether a press on the face has brought it out, and what a press does need not be told. */
  readonly isPressed: boolean;
}

/**
 * Whose turn it is and whose come after it, drawn over the table as a line of faces for as long as the
 * turn order runs: whoever is up at the left and large, those still to move after them, and past the mark
 * of the next round those who have had their turn. A face pressed brings the view to its piece, or, while
 * somebody is being chosen for something, is the one chosen.
 *
 * Whoever this seat cannot see is not in the line. Each piece is read on its own, so that one moved about
 * the table draws nothing anew here.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'turn-bar',
  templateUrl: './turn-bar.component.html',
  host: { class: 'contents' },
  imports: [
    NgTemplateOutlet,
    DraggableDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    TableToolDirective,
    FacePictureDirective,
    FadedEndsDirective,
    SafePipe,
    TurnDueComponent,
    TranslocoModule,
  ],
})
export class TurnBarComponent {
  private readonly turnOrder = inject(TurnOrderService);
  private readonly line = inject(TurnLineService);
  private readonly aims = inject(TurnAimService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly names = inject(PieceNameService);
  private readonly creatureTypes = inject(CreatureTypesService);
  private readonly parties = inject(PartyService);
  private readonly gaugeNames = inject(PieceGaugeNamesService);
  private readonly disclosure = inject(DisclosureService);
  private readonly selection = inject(SelectionSignalService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly thirdPerson = inject(ThirdPersonService);
  private readonly places = inject(PiecePlaceService);
  private readonly tabletop = inject(TabletopService);
  private readonly motion = inject(MotionService);
  private readonly dock = inject(PanelDockService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly sideOrder = inject(SideOrderService);
  private readonly roomSettings = inject(RoomSettingWriteService);
  private readonly roomSettingsView = inject(RoomSettingsViewService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly pieceMenu = inject(PieceQuickActionsService);
  protected readonly widgets = inject(WidgetVisibilityService);
  protected readonly mobile = inject(MobileLayoutService);

  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  private readonly row = viewChild<ElementRef<HTMLElement>>('row');
  private readonly place = viewChild(WidgetPlaceDirective);
  private readonly toolDock = viewChild(ToolDockDirective);

  protected readonly widgetName = WIDGET_TURN_BAR;
  protected readonly fallback = topMiddleFallback(TOP_PX);
  protected readonly dockHead: DockToolHead = {
    icon: 'hourglass_top',
    label: 'feature.turnBar.label',
    hide: () => this.close(),
  };
  protected readonly keptStripes = HIDDEN_GAUGE_STRIPES;
  protected readonly peekLayer = Z_POINTER_PEEK;
  protected readonly peekWidth = PEEK_WIDTH_PX;
  protected readonly frameColourOf = frameColourOf;
  protected readonly nowColour = NOW_COLOUR;
  protected readonly faceGroundOf = faceGroundOf;
  protected readonly skull = SKULL;
  protected readonly faceCoinOf = faceCoinOf;
  protected readonly faceCoinSizeOf = faceCoinSizeOf;
  protected readonly creatureTypeKey = creatureTypeKey;
  protected readonly coinOf = creatureCoinUrl;

  protected readonly shows = computed(() => this.widgets.turnBar() && this.turnOrder.isRunning());
  protected readonly round = computed(() => this.turnOrder.progress().round);
  /** The side the bar is drawn docked at; null while it floats. */
  private readonly dockedSide = computed(() => this.toolDock()?.markedSide() ?? null);
  /** Whether it is docked in a column, where each face has a line of its own. */
  protected readonly isInColumn = computed(() => {
    const side = this.dockedSide();
    return side === 'left' || side === 'right';
  });
  protected readonly look = computed(() => turnBarLookOf(this.dockedSide() !== null, this.isInColumn()));

  /** What each piece shows, read again only as that piece, or what its card reads, changes. */
  private cards = new Map<GameCharacter, Signal<TurnCard>>();

  protected readonly entries = computed<readonly Entry[]>(() => {
    const { phase, round, held } = this.turnOrder.progress();
    const companions = this.line.companions();
    const partsAlong = this.line.partsAlong();
    const targets = this.aims.aiming()?.targets;
    const kept = new Map<GameCharacter, Signal<TurnCard>>();
    const cardOf = (piece: GameCharacter): Signal<TurnCard> => {
      const card = this.cards.get(piece) ?? this.cardOf(piece);
      kept.set(piece, card);
      return card;
    };
    const entries = this.line.entries().map((entry, index): Entry => {
      if (entry.kind === 'round') return { ...entry, key: 'round' };
      if (entry.kind === 'side') {
        const name = this.turnOrder.sideName(entry.side);
        return {
          kind: 'side',
          key: `side-${index}`,
          side: entry.side,
          name,
          color: this.turnOrder.sideColor(entry.side) || PLAIN_COLOUR,
        };
      }
      const piece = entry.isUnseen ? null : this.line.pieceOf(entry.identifier);
      const card = piece ? cardOf(piece)() : null;
      const face: FaceInLine = {
        ...entry,
        key: entry.isUnseen ? UNSEEN_KEY : entry.identifier,
        card,
        companions: entry.isUnseen ? [] : (companions.get(entry.identifier) ?? []),
        isHeld: !entry.isNow && held.has(entry.identifier),
        isDone: phase === 'acting' && entry.round > round,
        aim: entry.isUnseen ? null : (targets?.get(entry.identifier) ?? null),
        parts: [],
        partOf: null,
      };
      const parts = entry.isUnseen ? [] : (partsAlong.get(entry.identifier) ?? []);
      return {
        ...face,
        parts: parts.map((part) => ({
          ...face,
          identifier: part.identifier,
          key: part.identifier,
          card: cardOf(part)(),
          companions: [],
          aim: targets?.get(part.identifier) ?? null,
          partOf: card?.name ?? '',
        })),
      };
    });
    this.cards = kept;
    return entries;
  });

  /** The sides headed on the bar, which a side is moved past (see `SideOrderService.move`). */
  private readonly headedSides = computed(
    () => new Set(this.entries().flatMap((entry) => (entry.kind === 'side' ? [entry.side] : []))),
    { equal: (a, b) => a.size === b.size && [...a].every((side) => b.has(side)) }
  );

  /**
   * The ways each side headed on the bar may be moved in the order, past the sides headed on it; none
   * for a reader who may not change the room's settings of the round, who is offered nothing to move.
   */
  protected readonly sideMoves = computed<ReadonlyMap<string, SideMoves>>(() => {
    if (!this.sideOrder.mayReorder()) return new Map();
    const order = this.sideOrder.order();
    const headed = this.headedSides();
    return new Map([...headed].map((side) => [side, sideMovesOf(order, side, (one) => headed.has(one))]));
  });

  /** The heading a finger has brought out the buttons of, which a press anywhere else puts away. */
  protected readonly tappedSide = signal<string | null>(null);

  private readonly peeked = signal<PeekPlace | null>(null);
  /** The face being told of, and where what is told of it stands. */
  protected readonly peek = computed(() => {
    const place = this.peeked();
    const face = place && this.faces().find(({ identifier }) => identifier === place.identifier);
    return place && face?.card ? { place, face, card: face.card } : null;
  });

  private readonly faces = computed(() =>
    this.entries().flatMap((entry) => (entry.kind === 'turn' ? [entry, ...entry.parts] : []))
  );
  /** Those somebody is being chosen among now, as one word that changes as they do. */
  private readonly aimedAt = computed(() =>
    this.faces()
      .flatMap(({ key, aim }) => (aim ? [key] : []))
      .join('/')
  );

  /** The ring about the piece on the table whose face is pointed at. */
  private readonly ring = computed<readonly FloorMarkLayer[]>(() => {
    const piece = this.peek()?.card.piece;
    if (!piece) return [];
    this.objectChange.versionOf(piece.identifier)();
    if (piece.location.name !== 'table') return [];
    const { x, y, z } = this.places.standingCentreOf(piece);
    const r = pieceCentreOffsetPx(piece, this.tabletop.gridSize()) * RING_AT;
    const stroke = { colour: NOW_COLOUR, widthPx: RING_PX };
    return [{ heightPx: z + RING_LIFT, marks: [{ kind: 'circle', x, y, r, stroke }] }];
  });

  /** Where each face stood when it was last drawn, and who was up then. */
  private stood = new Map<string, number>();
  private wasUp = '';

  constructor() {
    layFloorMarks('turn-bar', this.ring);
    effect(() => {
      const faces = this.shows() ? this.faces().filter(({ card }) => card !== null) : [];
      this.aims.showFaces(faces.map(({ identifier }) => identifier));
    });
    inject(DestroyRef).onDestroy(() => this.aims.showFaces([]));
    effect((onCleanup) => {
      if (!this.peeked()) return;
      const putAway = (event: Event) => {
        const row = this.row()?.nativeElement;
        if (!row || !event.composedPath().includes(row)) this.peeked.set(null);
      };
      document.addEventListener('pointerdown', putAway, true);
      window.addEventListener('resize', putAway);
      onCleanup(() => {
        document.removeEventListener('pointerdown', putAway, true);
        window.removeEventListener('resize', putAway);
      });
    });
    effect((onCleanup) => {
      const tapped = this.tappedSide();
      if (tapped === null) return;
      const putAway = (event: Event) => {
        const pressed = event.composedPath().some((node) => isHtmlElement(node) && node.dataset['sideKey'] === tapped);
        if (!pressed) this.tappedSide.set(null);
      };
      document.addEventListener('pointerdown', putAway, true);
      onCleanup(() => document.removeEventListener('pointerdown', putAway, true));
    });
    afterRenderEffect(() => {
      const line = this.faces().map(({ key }) => key);
      untracked(() => this.settle(line));
    });
    afterRenderEffect(() => {
      if (this.aimedAt() !== '') untracked(() => this.bringAimed());
    });
  }

  /** The classes of the name of a side, cut at as many lines as are left by the buttons that move it. */
  protected sideNameClasses(movable: boolean): string {
    return `${this.look().sideName} ${sideNameClampOf(this.isInColumn() ? null : this.sizeOf(false).height, movable)}`;
  }

  /**
   * The side of its face the name of the one acting now is drawn from: a name wider than the face runs
   * inward at either end of the line, which cuts off whatever stands past it.
   */
  protected nameSideOf(face: { readonly key: string }): string {
    const line = this.entries();
    if (line[0]?.key === face.key) return 'justify-start';
    return line.at(-1)?.key === face.key ? 'justify-end' : 'justify-center';
  }

  protected sizeOf(isNow: boolean): { readonly width: number; readonly height: number } {
    return faceSizeOf(isNow, this.mobile.isActive(), this.isInColumn());
  }

  /** What a face is called by whoever hears the screen read: its name and how it stands in the round. */
  protected labelOf({ card, isNow, isNext, isDone, isHeld, aim, partOf }: FaceInLine): string {
    const said = [card?.name ?? this.t('feature.turnOrder.unseenTurn')];
    if (partOf !== null) said.push(this.t('feature.turnOrder.partAlong', { body: partOf }));
    if (card?.creatureType) said.push(this.t(creatureTypeKey(card.creatureType)));
    if (isNow) said.push(this.t('feature.turnOrder.peekCurrent'));
    if (isNext) said.push(this.t('feature.turnOrder.peekNext'));
    if (isDone) said.push(this.t('feature.turnOrder.acted'));
    if (isHeld) said.push(this.t('feature.turnOrder.held'));
    if (card?.isDown) said.push(this.t('feature.turnBar.down'));
    for (const { gauge, numbers } of card?.gauges ?? []) said.push(`${gauge.name} ${numbers}`);
    return [...said, ...(aim?.told ?? [])].join(' / ');
  }

  protected companionNames(companions: readonly GameCharacter[]): string {
    return companions.map((piece) => this.names.shown(piece)).join(', ');
  }

  /** Chooses whoever a face is of where somebody is being chosen, and goes to see its piece otherwise. */
  protected press({ identifier, card, aim }: FaceInLine, event: Event): void {
    event.stopPropagation();
    if (!card) return;
    if (aim) {
      this.aims.aiming()?.press(identifier);
      return;
    }
    this.goTo(identifier, card.piece, event.currentTarget as HTMLElement);
  }

  /** Tells of the piece a face is of, picks it and brings the table round to it, unless seen through a piece's eyes. */
  private goTo(identifier: string, piece: GameCharacter, face: HTMLElement): void {
    this.peekAt(identifier, face, true);
    this.selection.selectObject(identifier, piece.aliasName);
    if (this.firstPerson.showing() || this.thirdPerson.following()) return;
    this.tableFocus.focusOn(piece);
  }

  /**
   * Offers what may be done with a piece's turn from a right click or a press held on its face, and what
   * the piece's own menu offers of it off the table, under the piece's name. The face of somebody unseen
   * leaves the click to the bar, which offers its docking.
   */
  protected onFaceMenu(entry: FaceInLine, event: MouseEvent): void {
    const piece = entry.card?.piece;
    if (!piece || !this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    const at = { ...this.pointers.pointers[0] };
    const { identifier } = entry;
    const turn = this.faceTurnOf(entry);
    const does: FaceMenuDoes = {
      setCurrent: () => this.turnOrder.setCurrent(identifier),
      actOut: () => this.turnOrder.actOut(identifier),
      unact: () => this.turnOrder.unact(identifier),
      hold: () => this.turnOrder.hold(identifier),
      interrupt: () => this.turnOrder.interrupt(identifier),
      openRoundSettings: this.roomSettings.mayChange('turnOrderMode') ? () => this.openRoundSettings() : undefined,
    };
    this.pieceMenu.withFaceEntries(piece, (entries) =>
      this.contextMenu.open(at, buildTurnBarFaceMenu(turn, does, this.t, entries), this.names.shown(piece))
    );
  }

  /**
   * How a piece stands in the round for its face's menu, or null where the reader may not take the turn
   * for it, and for a part, which acts in its body's turn.
   */
  private faceTurnOf({ identifier, isNow, partOf }: FaceInLine): FaceTurn | null {
    if (partOf !== null || !this.turnOrder.mayTakeTurnFor(identifier)) return null;
    return {
      inRound: isTurnUnderWay(this.turnOrder.phase),
      isNow,
      isActed: this.turnOrder.isActed(identifier),
      isHeld: this.turnOrder.isHeld(identifier),
      mayActOut: this.turnOrder.mayActOut(identifier),
      mayUnact: this.turnOrder.mayUnact(identifier),
      mayHold: this.turnOrder.mayHold(identifier),
      mayInterrupt: this.turnOrder.mayInterrupt(identifier),
    };
  }

  protected onOver({ identifier, aim }: FaceInLine, event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    this.peekAt(identifier, event.currentTarget as HTMLElement);
    if (aim) this.aims.aiming()?.point(identifier);
  }

  protected onOut(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    this.leave();
  }

  /** Tells of a face the keys have come to, and not of one a press has put the focus on. */
  protected onFocus({ identifier }: FaceInLine, event: FocusEvent): void {
    const face = event.currentTarget as HTMLElement;
    if (face.matches(':focus-visible')) this.peekAt(identifier, face);
  }

  protected leave(): void {
    this.peeked.set(null);
    this.aims.aiming()?.point(null);
  }

  /** Slides the line along under a wheel, which turns up and down where the line runs across. */
  protected onWheel(event: WheelEvent): void {
    const row = this.row()?.nativeElement;
    if (!row || row.scrollWidth <= row.clientWidth) return;
    event.preventDefault();
    row.scrollLeft += event.deltaY + event.deltaX;
  }

  protected onSlid(): void {
    this.peeked.set(null);
  }

  protected close(): void {
    this.widgets.turnBar.set(false);
  }

  /** Moves a side in the order past the sides headed on the bar, from a button beside its name. */
  protected moveSide(side: string, way: SideMove, event?: Event): void {
    event?.stopPropagation();
    const headed = this.headedSides();
    this.sideOrder.move(side, way, (one) => headed.has(one));
  }

  /** Brings out the buttons of a heading a finger or a pen has pressed, which a mouse brings out by being over it. */
  protected onSideTapped({ key, side }: SideHeading, event: PointerEvent): void {
    if (event.pointerType !== 'mouse' && this.sideMoves().has(side)) this.tappedSide.set(key);
  }

  /**
   * Offers what may be done with a side from a right click or a press held on its heading, and the
   * bar's docking after it; a reader who may not move the sides is offered the docking alone, as before.
   */
  protected onSideMenu(heading: SideHeading, event: MouseEvent): void {
    const moves = this.sideMoves().get(heading.side);
    if (!moves || !this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    const menu = buildTurnBarSideMenu(
      moves,
      (way) => this.moveSide(heading.side, way),
      () => this.openRoundSettings(),
      this.t
    );
    this.openMenu({ ...this.pointers.pointers[0] }, menu, heading.name);
  }

  /**
   * Offers how the round is taken from a right click or a press held on its box, and the bar's docking
   * after it; a reader who may not change the room's settings of the round is offered the docking alone.
   */
  protected onRoundMenu(event: MouseEvent): void {
    if (!this.roomSettings.mayChange('turnOrderMode') || !this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    const config = Config.instance;
    const menu = buildTurnBarRoundMenu(
      {
        mode: config.turnOrderMode,
        phaseMode: config.factionPhaseMode,
        skipsUnassigned: config.factionSkipUnassigned,
      },
      {
        mode: (mode) => this.roomSettings.write('turnOrderMode', mode),
        phaseMode: (mode) => this.roomSettings.write('factionPhaseMode', mode),
        skipsUnassigned: (skips) => this.roomSettings.write('factionSkipUnassigned', skips),
        openRoundSettings: () => this.openRoundSettings(),
      },
      this.t
    );
    this.openMenu({ ...this.pointers.pointers[0] }, menu, this.t('feature.turnBar.round'));
  }

  private openMenu(at: ContextMenuPoint, own: readonly ContextMenuAction[], title: string): void {
    withDockEntries(this.toolDock(), (docking) =>
      this.contextMenu.open(at, [...own, ...(docking.length > 0 ? [ContextMenuSeparator, ...docking] : [])], title)
    );
  }

  /** Opens the room settings on the round's part, where how the round is taken is set. */
  private openRoundSettings(): void {
    this.roomSettingsView.show('battle');
    this.roomPanels.open('roomSettings');
  }

  private peekAt(identifier: string, face: HTMLElement, isPressed = false): void {
    const box = face.getBoundingClientRect();
    const range = this.dock.tableRange();
    const least = range.left + PEEK_GAP_PX;
    const most = range.right - PEEK_WIDTH_PX - PEEK_GAP_PX;
    if (this.isInColumn()) {
      const isRight = this.toolDock()?.side() === 'right';
      const left = isRight ? box.left - PEEK_WIDTH_PX - PEEK_GAP_PX : box.right + PEEK_GAP_PX;
      this.peeked.set({ identifier, left, top: box.top, isAbove: false, isPressed });
      return;
    }
    const left = Math.max(least, Math.min(most, (box.left + box.right - PEEK_WIDTH_PX) / 2));
    const isAbove = box.top + box.bottom > range.top + range.bottom;
    const top = isAbove ? box.top - PEEK_GAP_PX : box.bottom + PEEK_GAP_PX;
    this.peeked.set({ identifier, left, top, isAbove, isPressed });
  }

  /**
   * Answers the line being drawn anew: the bar is put where it belongs at its new length, the line slid
   * back to whoever is up as that changes, and the faces that closed up slid there from where they stood.
   */
  private settle(line: readonly string[]): void {
    this.place()?.settle();
    const row = this.row()?.nativeElement;
    const bar = this.bar()?.nativeElement;
    if (!row || !bar) {
      this.stood.clear();
      return;
    }
    if (line[0] !== this.wasUp) {
      this.wasUp = line[0] ?? '';
      row.scrollLeft = 0;
      row.scrollTop = 0;
    }
    const isDown = this.isInColumn();
    const stands = new Map<string, number>();
    for (const face of row.querySelectorAll<HTMLElement>('[data-turn-face]')) {
      const key = face.dataset['turnFace']!;
      const at = isDown ? face.offsetTop : face.offsetLeft;
      stands.set(key, at);
      if (this.stood.size > 0 && this.motion.enabled()) this.move(face, this.stood.get(key), at, isDown);
    }
    this.stood = stands;
  }

  /** Slides the line to the first of those somebody is being chosen among, where none of them is to be seen. */
  private bringAimed(): void {
    const row = this.row()?.nativeElement;
    const aimed = row ? [...row.querySelectorAll<HTMLElement>('[data-aimed]')] : [];
    if (!row || aimed.length < 1) return;
    const behavior = this.motion.enabled() ? 'smooth' : 'auto';
    if (this.isInColumn()) {
      aimed[0].scrollIntoView?.({ block: 'nearest', behavior });
      return;
    }
    const { scrollLeft, clientWidth } = row;
    const isSeen = ({ offsetLeft, offsetWidth }: HTMLElement): boolean =>
      offsetLeft >= scrollLeft && offsetLeft + offsetWidth <= scrollLeft + clientWidth;
    if (aimed.some(isSeen)) return;
    const { offsetLeft, offsetWidth } = aimed[0];
    const left =
      offsetLeft < scrollLeft ? offsetLeft - AIMED_GAP_PX : offsetLeft + offsetWidth + AIMED_GAP_PX - clientWidth;
    row.scrollTo({ left, behavior });
  }

  private move(face: HTMLElement, from: number | undefined, to: number, isDown: boolean): void {
    if (from === to) return;
    if (from === undefined || from < to) {
      face.animate?.([{ opacity: 0, scale: 0.85 }, {}], { duration: COME_IN_MS, easing: 'ease-out' });
      return;
    }
    const by = `${from - to}px`;
    face.animate?.([{ translate: isDown ? `0 ${by}` : by }, { translate: '0 0' }], {
      duration: SLIDE_MS,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  }

  /** What one piece shows, worked out again only as the piece, the files, its party or the room's bars change. */
  private cardOf(piece: GameCharacter): Signal<TurnCard> {
    return computed<TurnCard>(
      () => {
        this.objectChange.versionOf(piece.identifier)();
        this.objectChange.fileVersion();
        this.objectChange.trackMyCursor();
        const detail = piece.detailDataElement;
        const gauges = rosterGaugesOf(detail, this.gaugeNames.roomNames(), this.disclosure.canView(piece));
        const first = gauges[0]?.gauge;
        const name = this.names.shown(piece);
        return {
          piece,
          name,
          initial: initialOf(name),
          image: piece.imageFile.url,
          color: this.parties.partyOf(piece)?.color ?? '',
          gauges,
          marks: piece.hideBuff ? [] : marksOf(piece),
          isDown: first !== undefined && isGaugeSpent(first.current, first.max, first.inverted),
          creatureType: this.names.isKept(piece) ? null : this.creatureTypes.typeOf(piece.rulesKey),
        };
      },
      { equal: sameCard }
    );
  }
}

function marksOf(piece: GameCharacter): TurnMark[] {
  return toBuffBadges(piece.buffDataElement).map(({ identifier, icon, iconUrl, name, color, rounds, expires }) => ({
    identifier,
    icon,
    iconUrl,
    name,
    color,
    rounds: expires ? rounds : null,
  }));
}

function sameCard(a: TurnCard, b: TurnCard): boolean {
  return (
    a.name === b.name &&
    a.image === b.image &&
    a.color === b.color &&
    a.isDown === b.isDown &&
    a.creatureType === b.creatureType &&
    sameList(a.gauges, b.gauges, (x, y) => x.numbers === y.numbers && sameFields(x.gauge, y.gauge)) &&
    sameEntries(a.marks, b.marks)
  );
}
