import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HeldTablePartsService, OTHER_PARTS } from '@axe/application/file/held-table-parts.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ModalContent, ModalService } from '@axe/application/ui/modal.service';
import { choosePack, EMPTY_PACK_SELECTION, pickForPack } from '@axe/domain/scenario-pack/pack-selection';
import { PACK_KINDS } from '@axe/domain/scenario-pack/scenario-pack';
import {
  type RowsTicked,
  TickGroupsComponent,
  type TickRow,
} from '@axe/ui/components/tick-groups/tick-groups.component';
import { TranslocoModule } from '@jsverse/transloco';

/** What becomes of the table on the page: closed whole, or closed but for what is picked of it. */
type TableWay = 'close' | 'pick';

/**
 * Asks, as the seat goes into a room, what becomes of the table opened on its page from a save: it is
 * closed for the room's, or things picked of it go along into the room. What a picked thing uses comes
 * along by itself, as a scene brings its table.
 *
 * Answers with the identifiers of the things to go along, none for a table closed whole, or with null
 * where the seat stays out.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'table-entry-dialog',
  templateUrl: './table-entry-dialog.component.html',
  imports: [TickGroupsComponent, TranslocoModule],
  host: { class: 'block text-ui-text', '(keydown.escape)': 'onEscape($event)' },
})
export class TableEntryDialogComponent implements ModalContent {
  private readonly modalService = inject(ModalService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly held = inject(HeldTablePartsService).open();
  private readonly firstWay = viewChild.required<ElementRef<HTMLInputElement>>('firstWay');

  readonly modalTitle = this.t('feature.lobby.tableEntry.title');
  readonly modalFitsContent = true;

  protected readonly kinds = [
    ...PACK_KINDS.map((key) => ({ key, label: this.t(`feature.scenarioPack.kind.${key}`) })),
    { key: OTHER_PARTS, label: this.t('feature.lobby.tableEntry.other') },
  ];
  protected readonly unnamed = this.t('feature.scenarioPack.unnamed');

  protected readonly way = signal<TableWay>('close');
  private readonly selection = signal(EMPTY_PACK_SELECTION);
  private readonly choice = computed(() => choosePack(this.selection(), (identifier) => this.held.usedIn(identifier)));

  protected readonly rows = computed<TickRow[]>(() => {
    const { included, usedBy } = this.choice();
    const names = new Map(this.held.parts.map(({ identifier, name }) => [identifier, name]));
    return this.held.parts.map(({ kind, identifier, name, folder, all }) => {
      const ticked = included.has(identifier);
      const user = usedBy.get(identifier)?.[0];
      const row = {
        kind,
        identifier,
        folder,
        ticked,
        name: all
          ? this.t('feature.lobby.tableEntry.allOfKind', { name: this.t(all.labelKey), count: all.count })
          : name,
      };
      if (user === undefined) return row;
      const said = { name: names.get(user) || this.unnamed };
      return { ...row, note: this.t(`feature.scenarioPack.${ticked ? 'usedBy' : 'leftOut'}`, said), warns: !ticked };
    });
  });

  /** The things to go along, by identifier. */
  private readonly along = computed(() => this.held.thingsOf(this.choice().included));
  protected readonly count = computed(() => (this.way() === 'pick' ? this.along().length : 0));
  protected readonly mayGoIn = computed(() => this.way() === 'close' || this.count() > 0);

  constructor() {
    afterNextRender(() => this.firstWay().nativeElement.focus());
  }

  protected tick({ identifiers, on }: RowsTicked): void {
    this.selection.update((selection) => pickForPack(selection, identifiers, on, this.choice()));
  }

  protected goIn(): void {
    if (this.mayGoIn()) this.modalService.resolve(this.way() === 'pick' ? this.along() : []);
  }

  protected stay(): void {
    this.modalService.resolve(null);
  }

  /** Stays out on Escape, keeping the key from the table behind. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.stay();
  }
}
