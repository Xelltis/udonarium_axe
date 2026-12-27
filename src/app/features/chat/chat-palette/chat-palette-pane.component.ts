import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { observeSize } from '@axe/core/util/observe-size';
import { GameCharacter } from '@axe/domain/character/game-character';
import { chatColorOf } from '@axe/domain/chat/chat-color';
import { PaletteRow } from '@axe/domain/chat/palette-rows';
import type { ChatPickRow } from '@axe/features/chat/chat-input/chat-pick-list';
import { ChatPickListComponent } from '@axe/features/chat/chat-input/chat-pick-list.component';
import { ChatPaletteColumnComponent } from '@axe/features/chat/chat-palette/chat-palette-column.component';
import {
  PALETTE_WRITTEN_LEAST_PX,
  PaletteDesk,
  palettesSideBySide,
} from '@axe/features/chat/chat-palette/palette-desk';
import { AnchoredPopover } from '@axe/ui/anchored-popover';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** A line of a palette, and the piece in whose palette it stands, which is who says it. */
export interface PaletteLinePicked {
  readonly piece: GameCharacter;
  readonly row: PaletteRow;
}

/** The size the list of pieces to add is given, as the lists of a chat box are. */
const PIECE_LIST_FIT = { width: 260, minHeight: 180 } as const;

/**
 * The palettes a window has out: a row of the pieces they belong to, to turn from one to another and
 * to get another out, and under it the palette turned to, or as many side by side as there is room for.
 *
 * What the lines pressed in it are put in is the window's to say, one box for all of them: each is
 * told with the piece it belongs to, which says it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'chat-palette-pane',
  templateUrl: './chat-palette-pane.component.html',
  host: { class: 'flex min-h-0 min-w-0 flex-col', 'data-testid': 'chat-palette-pane' },
  imports: [ChatPaletteColumnComponent, ChatPickListComponent, SafePipe, TranslocoModule, UiEmptyStateComponent],
})
export class ChatPalettePaneComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly vision = inject(VisionService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly names = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);

  /** The palettes out, which the window keeps. */
  readonly desk = input.required<PaletteDesk>();

  /** The chat tab the lines are said in, whose rolls fill in a `{目標値}` being written. */
  readonly tabIdentifier = input('');

  /** The line in the window's box, picked out in the palette it stands in. */
  readonly pressed = input<PaletteLinePicked | null>(null);

  /** A line to say, pressed. */
  readonly picked = output<PaletteLinePicked>();

  /** A line taken from a search with Enter, to be put in the box with the caret after it. */
  readonly pickedByKey = output<PaletteLinePicked>();

  /** Told as a palette's text opens to be written, and as it closes, for the pane to be given room. */
  readonly editing = output<boolean>();

  /** Told as the reader sets the palettes side by side, or no longer, with how many are out. */
  readonly spread = output<boolean>();

  private readonly addButton = viewChild<ElementRef<HTMLElement>>('addButton');
  private readonly pieceList = viewChild('pieceList', { read: ChatPickListComponent });

  /** How wide the pane is drawn, in px; 0 until it is measured. */
  private readonly width = signal(0);

  /** The piece whose palette's text is being written, which then has the pane to itself. */
  private readonly written = signal<string | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);
    const stop = observeSize(this.host.nativeElement, ({ width }) => this.width.set(width));
    destroyRef.onDestroy(() => {
      stop();
      this.closePieces();
    });
  }

  /** The pieces whose palettes are drawn: the one turned to, or those side by side. */
  readonly shown = computed<GameCharacter[]>(() => {
    const { pieces, current, sideBySide } = this.desk();
    const piece = current();
    if (!piece) return [];
    const written = pieces().find((one) => one.identifier === this.written());
    if (written) return [written];
    return sideBySide() ? palettesSideBySide(pieces(), piece, this.width()) : [piece];
  });

  /** Whether the lists are too narrow for lines as they are written, and show the name of each first. */
  protected readonly namesFirst = computed(() => {
    const width = this.width();
    return width > 0 && width / Math.max(1, this.shown().length) < PALETTE_WRITTEN_LEAST_PX;
  });

  /** The pieces as the row over the palettes shows them. */
  protected readonly faces = computed(() => {
    this.objectChange.fileVersion();
    this.objectChange.versionOf('TurnState')();
    const shown = this.shown();
    const current = this.desk().current();
    return this.desk()
      .pieces()
      .map((piece) => {
        this.objectChange.versionOf(piece.identifier)();
        return {
          identifier: piece.identifier,
          name: this.names.shown(piece),
          url: piece.imageFile?.url ?? '',
          ink: chatColorOf(piece, 0),
          shown: shown.includes(piece),
          named: shown.length === 1 && piece === current,
          onTurn: this.turnOrder.currentIdentifier === piece.identifier,
        };
      });
  });

  protected readonly toolClass =
    'text-ui-muted hover:bg-ui-hover hover:text-ui-text aria-pressed:bg-ui-accent-bg aria-pressed:text-ui-accent aria-expanded:bg-ui-hover rounded-ui-sm m-0 flex size-6.5 shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-0 hover:shadow-none pointer-coarse:size-8 [&_.material-icons]:text-[17px]!';

  /** The first letter of a name, drawn where a piece has no picture. */
  protected initialOf(name: string): string {
    return [...name.trim()][0] ?? '';
  }

  /** Turns to a piece, or sets the palettes side by side with it among them. */
  protected turnTo(identifier: string): void {
    this.written.set(null);
    this.desk().open(identifier);
  }

  /** Sets the palettes side by side, or shows the one turned to alone. */
  protected toggleSideBySide(): void {
    const desk = this.desk();
    desk.sideBySide.update((sideBySide) => !sideBySide);
    this.spread.emit(desk.sideBySide());
  }

  protected tellEditing(piece: GameCharacter, editing: boolean): void {
    this.written.set(editing ? piece.identifier : null);
    this.editing.emit(editing);
  }

  /** The line picked out in the palette of a piece, or -1 for none. */
  protected lineOf(piece: GameCharacter): number {
    const pressed = this.pressed();
    return pressed?.piece === piece ? pressed.row.lineIndex : -1;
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

  /** Gets the palette of the piece picked out and turns to it. */
  protected pickPiece(identifier: string): void {
    this.closePieces();
    this.turnTo(identifier);
  }

  /** Gets the palette of a piece out beside the others, or puts it away, the list staying open for more. */
  protected tickPiece(identifier: string): void {
    const desk = this.desk();
    if (desk.has(identifier)) desk.putAway(identifier);
    else desk.open(identifier);
  }
}
