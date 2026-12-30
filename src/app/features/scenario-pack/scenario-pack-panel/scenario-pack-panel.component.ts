import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import {
  ScenarioPackExportService,
  type ScenarioPackSource,
} from '@axe/application/scenario-pack/scenario-pack-export.service';
import {
  type PackContents,
  ScenarioPackImportService,
} from '@axe/application/scenario-pack/scenario-pack-import.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Logger } from '@axe/core/logging/logger';
import { readZipEntries } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { formatSnapshotByteSize } from '@axe/core/util/snapshot-format';
import { choosePack, EMPTY_PACK_SELECTION, pickForPack } from '@axe/domain/scenario-pack/pack-selection';
import { PACK_KINDS } from '@axe/domain/scenario-pack/scenario-pack';
import { HandRoundViewComponent } from '@axe/features/scenario-pack/hand-round-view/hand-round-view.component';
import { ScenarioPackInboxService } from '@axe/features/scenario-pack/scenario-pack-inbox.service';
import {
  type RowsTicked,
  TickGroupsComponent,
  type TickRow,
} from '@axe/ui/components/tick-groups/tick-groups.component';
import { TranslocoModule } from '@jsverse/transloco';

/** Which part of the panel is shown: writing parts out, adding them, or handing the whole room round. */
type PackView = 'export' | 'add' | 'round';

/** How long the notice of what was added stays, as it says where to look for it. */
const ADDED_NOTICE_MS = 10_000;

/**
 * The panel of scenario parts: the game master ticks what goes into a zip, what those use coming along by
 * itself, and whoever may bring in a room ticks what to add from such a zip, or from a saved room.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'scenario-pack-panel',
  templateUrl: './scenario-pack-panel.component.html',
  imports: [FormsModule, HandRoundViewComponent, TickGroupsComponent, TranslocoModule],
  host: { class: 'block h-full' },
})
export class ScenarioPackPanelComponent {
  private readonly exporting = inject(ScenarioPackExportService);
  private readonly importing = inject(ScenarioPackImportService);
  private readonly inbox = inject(ScenarioPackInboxService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly kinds = PACK_KINDS.map((key) => ({ key, label: this.t(`feature.scenarioPack.kind.${key}`) }));
  protected readonly unnamed = this.t('feature.scenarioPack.unnamed');
  protected readonly mayExport = this.exporting.mayExport();
  protected readonly view = signal<PackView>(this.mayExport ? 'export' : 'add');

  /** The parts of the room, read as writing them out is first shown, and again on coming back to it. */
  private readonly source = signal<ScenarioPackSource | null>(null);
  private readonly selection = signal(EMPTY_PACK_SELECTION);
  private readonly choice = computed(() => {
    const source = this.source();
    return choosePack(this.selection(), (identifier) => source?.usedIn(identifier) ?? []);
  });

  protected readonly exportRows = computed<TickRow[]>(() => {
    const candidates = this.source()?.candidates ?? [];
    const { included, usedBy } = this.choice();
    const names = new Map(candidates.map(({ identifier, name }) => [identifier, name]));
    return candidates.map((candidate) => {
      const ticked = included.has(candidate.identifier);
      const user = usedBy.get(candidate.identifier)?.[0];
      const name = user === undefined ? '' : names.get(user) || this.t('feature.scenarioPack.unnamed');
      return {
        ...candidate,
        ticked,
        ...(user === undefined
          ? {}
          : { note: this.t(`feature.scenarioPack.${ticked ? 'usedBy' : 'leftOut'}`, { name }), warns: !ticked }),
      };
    });
  });

  private readonly included = computed(() => [...this.choice().included]);
  /** The music and sounds the parts ticked name, which go in only on asking. */
  protected readonly sounds = computed(() => this.source()?.audiosOf(this.included()) ?? []);
  protected readonly withSounds = signal(false);
  protected readonly fileName = signal(this.t('feature.scenarioPack.fileDefault'));
  protected readonly saving = signal<number | null>(null);

  protected readonly total = computed(() => {
    const included = this.included();
    const size = this.source()?.sizeOf(included, this.withSounds() ? this.sounds() : []) ?? 0;
    return { count: included.length, size: formatSnapshotByteSize(size) };
  });

  protected readonly mayAdd = this.importing.mayAdd();
  protected readonly contents = signal<PackContents | null>(null);
  private readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly adding = signal(false);
  protected readonly pickedCount = computed(() => this.picked().size);

  protected readonly addRows = computed<TickRow[]>(() =>
    (this.contents()?.items ?? []).map((item) => ({
      kind: item.kind,
      identifier: item.identifier,
      name: item.name,
      folder: item.folder,
      ticked: this.picked().has(item.identifier),
      ...(this.importing.isNameTaken(item) ? { note: this.t('feature.scenarioPack.sameName'), warns: true } : {}),
    }))
  );

  constructor() {
    if (this.mayExport) this.source.set(this.exporting.open());
    effect(() => {
      const dropped = this.inbox.dropped();
      if (!dropped) return;
      untracked(() => {
        this.inbox.dropped.set(null);
        void this.openContents(dropped.entries, dropped.fileName);
      });
    });
  }

  protected show(view: PackView): void {
    if (view === 'export' && this.view() !== 'export') this.source.set(this.exporting.open());
    this.view.set(view);
  }

  protected tickExport({ identifiers, on }: RowsTicked): void {
    this.selection.update((selection) => pickForPack(selection, identifiers, on, this.choice()));
  }

  protected tickAdd({ identifiers, on }: RowsTicked): void {
    this.picked.update((picked) => {
      const next = new Set(picked);
      for (const identifier of identifiers) {
        if (on) next.add(identifier);
        else next.delete(identifier);
      }
      return next;
    });
  }

  protected async save(): Promise<void> {
    const source = this.source();
    if (!source || this.included().length < 1 || this.saving() !== null) return;
    this.saving.set(0);
    const name = this.fileName().trim() || this.t('feature.scenarioPack.fileDefault');
    try {
      await source.save(this.included(), this.withSounds() ? this.sounds() : [], name, (percent) =>
        this.saving.set(percent)
      );
    } finally {
      this.saving.set(null);
    }
  }

  protected async choose(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let entries: ZipEntry[] = [];
    try {
      entries = await readZipEntries(file);
    } catch (reason) {
      Logger.warn('[ScenarioPack] zipを読めませんでした', reason);
    }
    await this.openContents(entries, file.name);
  }

  protected leave(): void {
    this.contents.set(null);
    this.picked.set(new Set());
  }

  protected async add(): Promise<void> {
    const contents = this.contents();
    if (!contents || this.adding() || this.picked().size < 1) return;
    this.adding.set(true);
    try {
      const added = await this.importing.add(contents, this.picked());
      const count = [...added.values()].reduce((sum, one) => sum + one, 0);
      this.snackbar.show(this.t('feature.scenarioPack.added', { count }), { ms: ADDED_NOTICE_MS });
      this.leave();
    } finally {
      this.adding.set(false);
    }
  }

  private async openContents(entries: readonly ZipEntry[], fileName: string): Promise<void> {
    this.view.set('add');
    const contents = this.mayAdd ? await this.importing.open(entries, fileName) : null;
    if (!contents) {
      const why = this.mayAdd ? 'unreadable' : 'notAllowed';
      this.snackbar.show(this.t(`feature.scenarioPack.${why}`, { name: fileName }));
    }
    this.contents.set(contents);
    this.picked.set(new Set(contents?.isRoom ? [] : contents?.items.map(({ identifier }) => identifier)));
  }
}
