import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PartJoinService } from '@axe/application/tabletop/part-join.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuSeparator, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { sheetPanelTitle } from '@axe/application/ui/sheet-panel';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readWrittenParts } from '@axe/domain/character/part-line';
import { lifeElementOf, lifeNameFor } from '@axe/domain/character/part-sheet';
import { type PartTurns, readPartTurns } from '@axe/domain/tabletop/ride/ride-rules';
import { openPartLook } from '@axe/features/character/part-setup/open-part-panels';
import { type LifeFigure, PartSetupService } from '@axe/features/character/part-setup/part-setup.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** The names offered to be put in the line at a press, by the words they are written with in the screen's language. */
const PART_WORDS = ['head', 'body', 'rightArm', 'leftArm', 'legs', 'wings', 'tail'] as const;

/** Whole creatures offered at a press, each by the parts it is made of. */
const PART_SETS = [
  { key: 'humanoid', words: ['head', 'body', 'rightArm', 'leftArm', 'legs'] },
  { key: 'beast', words: ['head', 'body', 'foreLegs', 'hindLegs', 'tail'] },
  { key: 'dragon', words: ['head', 'body', 'rightWing', 'leftWing', 'tail'] },
] as const;

/** A part as a row of the panel shows it. */
interface PartRow {
  readonly part: GameCharacter;
  readonly name: string;
  /** What it lives by: the name of the resource, what is left and all of it; no figures where it lives by nothing. */
  readonly life: string;
  readonly now: number | null;
  readonly max: number | null;
}

/** A piece on the table that could be made a part, as the list to choose from shows it. */
interface JoinerRow {
  readonly piece: GameCharacter;
  readonly name: string;
  readonly url: string;
  readonly ticked: boolean;
}

/**
 * The parts of a body, all in one place: a line that makes as many as it names, each with what it lives
 * by (`readWrittenParts`), a row for each to rename, set, reorder, take off and delete, how they take
 * their turns, and the pieces on the table to choose more from.
 */
@Component({
  selector: 'part-setup-panel',
  templateUrl: './part-setup-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  imports: [TranslocoModule, SafePipe],
})
export class PartSetupPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly parts = inject(PiecePartsService);
  private readonly partJoin = inject(PartJoinService);
  private readonly setup = inject(PartSetupService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly names = inject(PieceNameService);
  private readonly images = inject(ImageService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly panels = inject(PanelService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly lineBox = viewChild<ElementRef<HTMLInputElement>>('lineBox');

  /** The body whose parts these are, by its identifier. */
  readonly bodyIdentifier = signal('');
  /** What is written to make parts of, before it is sent. */
  protected readonly line = signal('');
  /** Whether the list of the pieces on the table to choose from stands open, and the ones ticked in it. */
  protected readonly picking = signal(false);
  private readonly ticked = signal<ReadonlySet<string>>(new Set());

  protected readonly words = PART_WORDS;
  protected readonly sets = PART_SETS;
  protected readonly ways: readonly PartTurns[] = ['together', 'own'];

  /** Every piece in the room followed, since any of them may be a part, become one, or stand in the way of it. */
  private readonly pieces = computed(
    () => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      const pieces = this.objectStore.getObjects<GameCharacter>(GameCharacter);
      for (const piece of pieces) this.objectChange.versionOf(piece.identifier)();
      return pieces;
    },
    { equal: () => false }
  );

  protected readonly body = computed(
    () => this.pieces().find((piece) => piece.identifier === this.bodyIdentifier()) ?? null,
    { equal: () => false }
  );

  /** Whether this reader may change the parts, and whether they may make new ones besides. */
  protected readonly canEdit = computed(() => {
    const body = this.body();
    return body !== null && this.parts.mayHaveParts(body);
  });
  protected readonly canMake = computed(() => {
    const body = this.body();
    return body !== null && this.setup.mayMake(body);
  });

  protected readonly rows = computed<PartRow[]>(() => {
    const body = this.body();
    if (!body) return [];
    return this.parts.partsOf(body).map((part) => {
      const life = lifeElementOf(part);
      return {
        part,
        name: this.names.shown(part),
        life: life?.name ?? lifeNameFor(body),
        now: life ? Number(life.currentValue) || 0 : null,
        max: life ? Number(life.value) || 0 : null,
      };
    });
  });

  /** How the parts take their turns, and whether that waits on somebody here with an older version. */
  protected readonly turns = computed(() => {
    const body = this.body();
    const set: PartTurns = body ? readPartTurns(body.partTurns) : 'together';
    return { set, heldBack: set === 'own' && this.turnOrder.partTurnsHeldBack() };
  });

  protected readonly joiners = computed<JoinerRow[]>(() => {
    const body = this.body();
    if (!body || !this.picking()) return [];
    this.objectChange.fileVersion();
    const ticked = this.ticked();
    return this.setup.joinersOf(body).map((piece) => ({
      piece,
      name: this.names.shown(piece),
      url: this.images.getEmptyOr(piece.imageFile).url,
      ticked: ticked.has(piece.identifier),
    }));
  });
  protected readonly tickedCount = computed(() => this.joiners().filter((one) => one.ticked).length);

  constructor() {
    closeWhenOffTheTable(() => {
      const identifier = this.bodyIdentifier();
      return identifier === '' || this.canEdit();
    });
  }

  /** Makes the parts the line names, and leaves the line ready for more. */
  protected add(event: Event): void {
    event.preventDefault();
    const body = this.body();
    const written = readWrittenParts(this.line());
    if (!body || written.length < 1) return;
    if (this.setup.make(body, written).length > 0) this.line.set('');
    this.lineBox()?.nativeElement.focus();
  }

  protected word(key: string): string {
    return this.t(`feature.ride.part.setup.word_${key}`);
  }

  /** Puts names in the line after what is written there, for their figures to be written behind them. */
  protected write(keys: readonly string[]): void {
    const words = keys.map((key) => this.word(key));
    this.line.update((line) => [line.trim(), ...words].filter((word) => word.length > 0).join(' '));
    this.lineBox()?.nativeElement.focus();
  }

  protected rename(row: PartRow, box: HTMLInputElement): void {
    const name = box.value.trim();
    if (name.length > 0) row.part.name = name;
    else box.value = row.name;
  }

  protected writeLife(row: PartRow, figure: LifeFigure, box: HTMLInputElement): void {
    const body = this.body();
    const was = figure === 'now' ? row.now : row.max;
    if (!body || box.value.trim() === '' || !this.setup.writeLife(row.part, body, figure, Number(box.value))) {
      box.value = was === null ? '' : String(was);
    }
  }

  protected takeOff(row: PartRow): void {
    this.partJoin.detach(row.part);
  }

  /** What else may be done with a part, as a menu by its row. */
  protected openMore(row: PartRow, event: MouseEvent): void {
    const said = (key: string) => this.t(`feature.ride.part.setup.${key}`);
    const at = this.rows().findIndex((one) => one.part === row.part);
    const point = { x: event.clientX, y: event.clientY };
    this.contextMenu.open(
      point,
      [
        { name: said('openSheet'), action: () => this.openSheet(row) },
        { name: said('editLook'), action: () => this.editLook(row, point) },
        ContextMenuSeparator,
        { name: said('up'), enabled: at > 0, action: () => this.setup.movePlace(row.part, -1) },
        { name: said('down'), enabled: at < this.rows().length - 1, action: () => this.setup.movePlace(row.part, 1) },
        ContextMenuSeparator,
        { name: said('remove'), action: () => void this.remove(row) },
      ],
      row.name
    );
  }

  private openSheet(row: PartRow): void {
    const title = sheetPanelTitle(this.t('feature.character.panel.sheet'), row.name);
    this.objectPanels.openSheet(row.part, title, { width: 800, height: 600 });
  }

  private editLook(row: PartRow, at: { x: number; y: number }): void {
    const body = this.body();
    if (!body) return;
    openPartLook({ panels: this.panels, t: this.t, at, bodyName: this.names.shown(body) }, body, row.part);
  }

  private async remove(row: PartRow): Promise<void> {
    const message = this.t('feature.ride.part.setup.removeConfirm', { name: row.name });
    if (await this.confirm.ask({ message, about: row.part })) row.part.destroy();
  }

  protected setTurns(turns: PartTurns): void {
    const body = this.body();
    if (body) this.partJoin.setPartTurns(body, turns);
  }

  protected togglePicking(): void {
    this.picking.update((open) => !open);
    this.ticked.set(new Set());
  }

  protected toggleJoiner(piece: GameCharacter): void {
    const ticked = new Set(this.ticked());
    if (!ticked.delete(piece.identifier)) ticked.add(piece.identifier);
    this.ticked.set(ticked);
  }

  protected joinTicked(): void {
    const body = this.body();
    if (!body) return;
    const joining = untracked(this.joiners).filter((one) => one.ticked);
    this.partJoin.join(
      joining.map((one) => one.piece),
      body
    );
    this.togglePicking();
  }
}
