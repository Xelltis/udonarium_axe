import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import type { PaletteLinePicked } from '@axe/application/chat/chat-palette-registry.service';
import { PaletteLookService } from '@axe/application/chat/palette-look.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { scrollWithin } from '@axe/core/util/scroll-within';
import { GameCharacter } from '@axe/domain/character/game-character';
import { chatColorOf } from '@axe/domain/chat/chat-color';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { ChatPickRow } from '@axe/features/chat/chat-input/chat-pick-list';
import { ChatPickListComponent } from '@axe/features/chat/chat-input/chat-pick-list.component';
import { ChatPaletteColumnComponent } from '@axe/features/chat/chat-palette/chat-palette-column.component';
import { PaletteDesk, type PaletteOut } from '@axe/features/chat/chat-palette/palette-desk';
import type { PaletteMenuEntry } from '@axe/features/chat/chat-palette/palette-menu-entry';
import { PaletteNameCarry } from '@axe/features/chat/chat-palette/palette-name-carry';
import { type PaletteNameRow, PaletteNameRowsService } from '@axe/features/chat/chat-palette/palette-name-rows.service';
import { palettePieceWidthClass } from '@axe/features/chat/chat-palette/palette-tab-width';
import { PaletteWordsDirective } from '@axe/features/chat/chat-palette/palette-words.directive';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { AnchoredPopover } from '@axe/ui/anchored-popover';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** Where on a window just parted from another the pointer is, from its corner: on its title, past the name's start. */
const PARTED_HOLD = { x: 60, y: 14 } as const;

/** The size the list of pieces to add is given, as the lists of a chat box are. */
const PIECE_LIST_FIT = { width: 260, minHeight: 180 } as const;

/**
 * The palettes a window has out: a row of the pieces they belong to, by name, to turn from one to
 * another and to get another out, and under it the palette turned to. A crowd played from one palette
 * stands in the row as one, with a row to choose which of them says the lines, or all.
 *
 * What the lines pressed in it are put in is the window's to say, one box for all of them: each is
 * told with the pieces that say it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-pane',
  templateUrl: './chat-palette-pane.component.html',
  host: { class: '@container flex min-h-0 min-w-0 flex-col', 'data-testid': 'chat-palette-pane' },
  imports: [
    ChatPaletteColumnComponent,
    ChatPickListComponent,
    NgTemplateOutlet,
    PaletteWordsDirective,
    SafePipe,
    TranslocoModule,
    UiEmptyStateComponent,
  ],
})
export class ChatPalettePaneComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly vision = inject(VisionService);
  private readonly injector = inject(Injector);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly rolePermission = inject(RolePermissionService);
  protected readonly names = inject(PieceNameService);
  private readonly look = inject(PaletteLookService);
  private readonly t = inject(TRANSLATE_FN);

  /** The palettes out, which the window keeps. */
  readonly desk = input.required<PaletteDesk>();

  /** The chat tab the lines are said in, whose rolls fill in a `{目標値}` being written. */
  readonly tabIdentifier = input('');

  /** The line in the window's box, picked out in the palette it stands in. */
  readonly pressed = input<PaletteLinePicked | null>(null);

  /** The identifier of whoever writes in the box the lines go into; null where there is no telling. */
  readonly speaker = input<string | null>(null);

  /** Whether the box speaks as whichever piece is turned to of itself, a game master's among them. */
  readonly speaksAsTurned = input(false);

  /** Whom the box is to speak as: the piece whose palette is turned to, or this seat itself again. */
  readonly speakAs = output<string>();

  /**
   * Whom the box is to go on speaking as, by the reader turning from the palette of the piece it speaks as
   * to another: told apart from {@link speakAs}, as nobody asked for the box to write in it.
   */
  readonly speaksAlong = output<string>();

  /** A line to say, pressed. */
  readonly picked = output<PaletteLinePicked>();

  /** A line taken from a search with Enter, to be put in the box with the caret after it. */
  readonly pickedByKey = output<PaletteLinePicked>();

  /** A line to say at one press, from the mark at its end. */
  readonly said = output<PaletteLinePicked>();

  /** The last palette out put away from the row of names, for the window to put the empty pane away with it. */
  readonly lastPutAway = output();

  /** Whether the pane is a strip wider than it is high, the lines running on in columns under one row for the rest. */
  readonly flows = input(false);

  /**
   * What the menu of the window offers besides how its palettes look, in a window of palettes alone; null for
   * palettes that stand beside or over other things. Such a window is named after the piece turned to, so a
   * piece alone in it has no row of names, and it has the button to speak as the piece where its lines go.
   */
  readonly menu = input<readonly PaletteMenuEntry[] | null>(null);

  /** Whether the pieces whose palettes are out are named in a row over the lines. */
  protected readonly namesPieces = computed(() => !this.menu() || this.desk().out().length !== 1);

  protected readonly column = viewChild(ChatPaletteColumnComponent);
  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly pieceList = viewChild('pieceList', { read: ChatPickListComponent });

  private readonly pieceTabs = viewChild<ElementRef<HTMLElement>>('pieceTabs');
  private readonly ghost = viewChild<ElementRef<HTMLElement>>('ghost');
  private readonly rows = inject(PaletteNameRowsService);
  private readonly panels = inject(ObjectPanelService);
  private readonly panel = inject(PanelService);
  private readonly viewport = inject(ViewportService);

  /** How many names stand before the place one carried over them would have, let go of now; null for none. */
  protected readonly landsAt = signal<number | null>(null);

  /** The names of this pane, as one carried from here or from another window knows them. */
  private readonly row: PaletteNameRow = {
    pane: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    desk: () => this.desk(),
    names: () => [...(this.pieceTabs()?.nativeElement.querySelectorAll<HTMLElement>('[data-palette-name]') ?? [])],
    mark: (at) => this.landsAt.set(at),
  };

  /** Lets a name be carried to another place of the row, to another window, or to one of its own. */
  protected readonly carry = new PaletteNameCarry(this.rows, {
    row: () => this.row,
    scroller: () => this.pieceTabs()?.nativeElement ?? null,
    land: (out, { row, at }) => {
      if (at === null) return;
      if (row === this.row) this.moveTo(out, at);
      else if (row.desk().takeIn(out, at)) this.putAway(out);
    },
    mayPart: () => this.mayPart(),
    part: (out, x, y) => this.part(out, { x, y }),
    menu: (out, x, y) => this.openMenuAt({ x, y }, out),
  });

  /** Whether one of the palettes may have a window of its own: with others left here, and room on the screen for windows. */
  protected readonly mayPart = computed(
    () => this.desk().out().length > 1 && !this.viewport.isCompact() && !this.panel.windowed()
  );

  /** Has a name stand before as many of the names drawn, itself among them. */
  private moveTo(out: PaletteOut, at: number): void {
    const from = this.placeOf(out);
    this.desk().moveTo(out, at > from ? at - 1 : at);
  }

  private placeOf(out: PaletteOut): number {
    return this.desk()
      .out()
      .findIndex((one) => one.piece === out.piece || (!!one.crowd && one.crowd.name === out.crowd?.name));
  }

  /** Gives a palette a window of its own, which has its name under the pointer. */
  private part(out: PaletteOut, at?: { x: number; y: number }): void {
    this.panels.openChatPalette(out.piece, at ? { at, offset: PARTED_HOLD } : {});
    this.putAway(out);
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.closePieces();
      this.carry.giveUp();
    });
    effect((onCleanup) => onCleanup(this.rows.add(this.row)));
    // Heard as a listener of this kind alone may be: ahead of the names, and to keep the row from being scrolled.
    effect((onCleanup) => {
      const names = this.pieceTabs()?.nativeElement;
      if (!names) return;
      const click = (event: Event) => this.carry.click(event);
      const touch = (event: Event) => this.carry.touchMove(event);
      names.addEventListener('click', click, { capture: true });
      names.addEventListener('touchmove', touch, { passive: false });
      onCleanup(() => {
        names.removeEventListener('click', click, { capture: true });
        names.removeEventListener('touchmove', touch);
      });
    });
    // Over everything else, for the name to be seen wherever it is carried.
    effect(() => {
      const ghost = this.ghost()?.nativeElement;
      if (this.carry.carried()) ghost?.showPopover?.();
      else ghost?.hidePopover?.();
    });
    effect(() => this.speakAlong(this.speaker(), this.desk().turned()?.piece.identifier ?? null));
    afterRenderEffect(() => {
      this.desk().turned();
      const names = this.pieceTabs()?.nativeElement;
      const shown = names?.querySelector('[data-shown]');
      if (names && shown) scrollWithin(names, shown);
    });
  }

  /** The palette drawn: the one turned to, or none. */
  protected readonly shown = computed<PaletteOut[]>(() => {
    const turned = this.desk().turned();
    return turned ? [turned] : [];
  });

  /** The piece whose turn it is, by its identifier; empty for none. */
  protected readonly onTurn = computed(() => {
    this.objectChange.versionOf('TurnState')();
    return this.turnOrder.currentIdentifier ?? '';
  });

  /** The palettes out as the row over the lines names them. */
  protected readonly tabs = computed(() => {
    this.objectChange.fileVersion();
    const turned = this.desk().turned();
    const onTurn = this.onTurn();
    return this.desk()
      .out()
      .map((out) => {
        const { piece, crowd } = out;
        this.objectChange.versionOf(piece.identifier)();
        return {
          out,
          key: crowd?.name ?? piece.identifier,
          name: crowd?.name ?? this.names.shown(piece),
          url: piece.imageFile?.url ?? '',
          ink: chatColorOf(piece, 0),
          shown: out === turned,
          onTurn: (crowd?.members ?? [{ piece }]).some((member) => member.piece.identifier === onTurn),
        };
      });
  });

  /** Whether the names of the pieces are drawn as wide as one another. */
  protected readonly namesAlike = computed(() => this.look.pieceWidth() !== 'auto');
  /** How wide each name is drawn. */
  protected readonly nameWidth = computed(() => palettePieceWidthClass(this.look.pieceWidth()));

  protected readonly sayerClass =
    'border-ui-border-panel bg-ui-input text-ui-text hover:bg-ui-hover aria-pressed:border-ui-accent aria-pressed:bg-ui-accent-solid rounded-ui-sm relative m-0 flex h-6.5 min-w-8 cursor-pointer items-center justify-center border border-solid px-2 py-0 text-[12.5px] whitespace-nowrap hover:shadow-none aria-pressed:text-white pointer-coarse:h-9 pointer-coarse:min-w-11';

  /**
   * The piece whose palette is turned to, as one to write as, and whether the box speaks as it now for being
   * turned to. One a game master chose from the speakers is spoken as whatever is turned to, which the button
   * does not stand for.
   */
  readonly voice = computed(() => {
    const speaker = this.speaker();
    const piece = this.desk().turned()?.piece;
    if (speaker === null || !piece) return null;
    const { identifier } = piece;
    const isAlong =
      this.speaksAsTurned() || !this.rolePermission.isGameMaster() || this.desk().spokenAs() === identifier;
    return { identifier, name: this.names.shown(piece), speaking: isAlong && speaker === identifier };
  });

  /**
   * Has a game master who had the box speak as the piece whose palette was turned to speak as the one turned
   * to now (see `PaletteDesk.spokenAs`). A player speaks as whichever palette they turn to of itself (see
   * `PaletteDesk.voice`), and a game master who speaks as anyone else goes on doing so, to roll for one piece
   * after another over what they are telling.
   */
  private speakAlong(speaker: string | null, turned: string | null): void {
    const { spokenAs } = this.desk();
    const before = untracked(spokenAs);
    if (before === '' || speaker === null || turned === null) return;
    if (speaker === before && turned === before) return;
    const goesAlong = speaker === before && this.rolePermission.isGameMaster();
    spokenAs.set(goesAlong ? turned : '');
    if (goesAlong) this.speaksAlong.emit(turned);
  }

  /** Has the box speak as the piece whose palette is turned to, or as this seat again where it does. */
  toggleVoice({ identifier, speaking }: { identifier: string; speaking: boolean }): void {
    this.desk().spokenAs.set(speaking ? '' : identifier);
    this.speakAs.emit(speaking ? PeerCursor.myCursor.identifier : identifier);
  }

  /** Puts a palette away from its name, whichever is turned to, and has the window know once none is left. */
  protected putAway(out: PaletteOut): void {
    this.afterPuttingAway(() => this.desk().putAway(out.piece.identifier));
  }

  /** Puts a palette away with the middle button, as a tab of a browser is closed. */
  protected putAwayByWheel(event: MouseEvent, out: PaletteOut): void {
    if (event.button !== 1) return;
    event.preventDefault();
    this.putAway(out);
  }

  /** Lists what to do with a palette, on a right-click on its name; a finger held on it opens it by letting go. */
  protected openMenuOf(event: MouseEvent, { out }: { out: PaletteOut }): void {
    event.preventDefault();
    if (!this.carry.isUnderFinger) this.openMenuAt({ x: event.clientX, y: event.clientY }, out);
  }

  private openMenuAt(at: { x: number; y: number }, out: PaletteOut): void {
    const name = out.crowd?.name ?? this.names.shown(out.piece);
    const last = this.desk().out().length - 1;
    const isOnly = last < 1;
    const place = this.placeOf(out);
    const said = (key: string) => this.t(`feature.chat.palette.${key}`);
    this.contextMenu.open(
      at,
      [
        ...(place > 0 ? [{ name: said('moveFirst'), action: () => this.desk().moveTo(out, 0) }] : []),
        ...(place < last ? [{ name: said('moveLast'), action: () => this.desk().moveTo(out, last) }] : []),
        ...(this.mayPart() ? [{ name: said('part'), action: () => this.part(out, at) }] : []),
        { name: said('close'), action: () => this.putAway(out) },
        { name: said('closeOthers'), enabled: !isOnly, action: () => this.desk().putOthersAway(out) },
        { name: said('closeAll'), action: () => this.afterPuttingAway(() => this.desk().putAllAway()) },
      ],
      name
    );
  }

  private afterPuttingAway(put: () => void): void {
    put();
    if (this.desk().out().length === 0) this.lastPutAway.emit();
  }

  /** The first letter of a name, drawn where a piece has no picture. */
  protected initialOf(name: string): string {
    return [...name.trim()][0] ?? '';
  }

  /** The line picked out in the palette drawn, or -1 for none: the one last pressed, while its palette is the one turned to. */
  protected lineOf(): number {
    const pressed = this.pressed();
    const turned = this.desk().turned();
    if (!pressed || !turned) return -1;
    const kind = turned.crowd?.members.map(({ piece }) => piece.identifier) ?? [turned.piece.identifier];
    return pressed.sayers.some((sayer) => kind.includes(sayer)) ? pressed.row.lineIndex : -1;
  }

  private readonly piecesPopover = signal<AnchoredPopover | null>(null);
  protected readonly choosingPieces = computed(() => this.piecesPopover()?.isOpen() ?? false);

  /**
   * The pieces whose palettes this seat may get out, those on the table before the rest, ticked where
   * they are out. Read only while the list of them stands open, as it goes by every piece there is.
   */
  protected readonly pieceRows = computed<ChatPickRow[]>(() => {
    if (!this.choosingPieces()) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.trackMyCursor();
    const desk = this.desk();
    const rows = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter(
        (piece) =>
          piece.location.name !== 'graveyard' &&
          (desk.has(piece.identifier) || (desk.mayOpen(piece) && this.vision.mayBeNamed(piece)))
      )
      .map((piece) => ({ piece, onTable: piece.location.name === 'table' }))
      .sort((a, b) => Number(b.onTable) - Number(a.onTable));
    return rows.map(({ piece, onTable }) => ({
      id: piece.identifier,
      name: this.names.shown(piece),
      face: { url: piece.imageFile?.url ?? '', ink: chatColorOf(piece, 0) },
      group: this.t(onTable ? 'feature.gmTools.npcBar.scope_table' : 'feature.gmTools.npcBar.scope_away'),
      ticked: desk.has(piece.identifier),
    }));
  });

  /** Opens the list of the pieces whose palettes may be got out, or closes it. */
  protected togglePieces(): void {
    if (this.choosingPieces()) {
      this.closePieces();
      return;
    }
    const anchor = this.addButton()?.nativeElement;
    if (!anchor) return;
    const popover = new AnchoredPopover(
      () => anchor,
      () => this.pieceList()?.panel().nativeElement ?? null,
      PIECE_LIST_FIT
    );
    if (!popover.show()) return;
    this.piecesPopover.set(popover);
    afterNextRender(() => popover.place(), { injector: this.injector });
  }

  private closePieces(): void {
    const popover = this.piecesPopover();
    popover?.close();
    popover?.destroy();
    this.piecesPopover.set(null);
  }

  /** Gets the palette of the piece picked out, and turns to it. */
  protected pickPiece(identifier: string): void {
    this.closePieces();
    this.desk().open(identifier);
  }

  /** Gets the palette of a piece out beside the others, or puts it away, the list staying open for more. */
  protected tickPiece(identifier: string): void {
    const desk = this.desk();
    if (desk.has(identifier)) desk.putAway(identifier);
    else desk.open(identifier);
  }
}
