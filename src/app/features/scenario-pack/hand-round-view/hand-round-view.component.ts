import { ChangeDetectionStrategy, Component, computed, DOCUMENT, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { ScenarioProblem } from '@axe/application/scenario-share/scenario-door.service';
import { ScenarioExportService } from '@axe/application/scenario-share/scenario-export.service';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { downloadBlob } from '@axe/core/util/download-blob';
import { formatSnapshotByteSize } from '@axe/core/util/snapshot-format';
import {
  BLANK_ABOUT,
  MAX_LINE_LENGTH,
  MAX_SUMMARY_LENGTH,
  MAX_TITLE_LENGTH,
  readScenarioAbout,
  type ScenarioAbout,
  writeScenarioAbout,
} from '@axe/domain/scenario-share/scenario-about';
import { MAX_SCENARIO_BYTES } from '@axe/domain/scenario-share/scenario-link';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

/** The lines said of a scenario, in the order they are asked for. */
const LINES = ['author', 'system', 'warnings'] as const;
const SPANS = ['players', 'minutes'] as const;
const ENDS = ['min', 'max'] as const;

/**
 * Where a game master writes the room out as a scenario to hand round, saying what goes on its cover, and turns the
 * place its file was put in into a link that starts it. What was said is kept in this browser for the next time.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hand-round-view',
  templateUrl: './hand-round-view.component.html',
  imports: [FormsModule, SafePipe, TranslocoModule],
  host: { class: 'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3', 'data-testid': 'hand-round' },
})
export class HandRoundViewComponent {
  private readonly exporting = inject(ScenarioExportService);
  private readonly images = inject(ImageStorage);
  private readonly modals = inject(ModalService);
  private readonly clipboard = inject(ClipboardService);
  private readonly snackbar = inject(SnackbarService);
  private readonly page = inject(DOCUMENT).defaultView;
  private readonly t = inject(TRANSLATE_FN);

  protected readonly lines = LINES;
  protected readonly spans = SPANS;
  protected readonly ends = ENDS;
  protected readonly longest = { title: MAX_TITLE_LENGTH, summary: MAX_SUMMARY_LENGTH, line: MAX_LINE_LENGTH };
  protected readonly field =
    'border-ui-border-input bg-ui-input text-ui-text rounded-ui-sm m-0 w-full border border-solid px-2 py-1.5 text-[13px]';

  protected readonly about = signal<ScenarioAbout>(
    this.heldBefore() ?? { ...BLANK_ABOUT, language: inject(TranslocoService).getActiveLang() }
  );
  protected readonly scenes = BoardScene.all();
  protected readonly sounds = this.exporting.sounds();
  protected readonly withSounds = signal(false);
  protected readonly packing = signal(false);

  protected readonly coverUrl = computed(() => {
    const cover = this.about().cover;
    return cover ? (this.images.get(cover)?.url ?? '') : '';
  });
  /** What the author may want to see to before writing it out; only a missing title keeps them from it. */
  protected readonly wanting = computed(() => {
    const { title, cover, firstScene } = this.about();
    return [
      ...(title.trim() ? [] : ['title']),
      ...(cover ? [] : ['cover']),
      ...(firstScene ? [] : ['firstScene']),
      ...(this.withSounds() ? ['sounds'] : []),
    ];
  });

  protected readonly place = signal('');
  protected readonly trying = signal(false);
  protected readonly link = signal('');
  protected readonly problem = signal<ScenarioProblem | null>(null);

  constructor() {
    if (!this.scenes.some((scene) => scene.identifier === this.about().firstScene)) {
      this.say({ firstScene: this.scenes[0]?.identifier ?? '' });
    }
    if (!this.coverUrl()) this.say({ cover: '' });
    effect(() => writeLocal(STORAGE_KEYS.scenarioAbout, writeScenarioAbout(this.about())));
  }

  protected say(change: Partial<ScenarioAbout>): void {
    this.about.update((about) => ({ ...about, ...change }));
  }

  protected sayLine(line: (typeof LINES)[number], words: string): void {
    this.say({ [line]: words });
  }

  /** Sets one end of a span; one left empty goes by the other, and both empty say nothing. */
  protected sayEnd(of: (typeof SPANS)[number], end: (typeof ENDS)[number], written: number | null): void {
    const held = this.about()[of];
    const other = end === 'min' ? 'max' : 'min';
    const count = written && written > 0 ? Math.floor(written) : null;
    const beside = held?.[other] ?? count;
    this.say({ [of]: count === null || beside === null ? null : { ...held, [end]: count, [other]: beside } });
  }

  protected async chooseCover(): Promise<void> {
    const cover = await this.modals.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).catch(() => null);
    if (typeof cover === 'string') this.say({ cover });
  }

  protected async save(): Promise<void> {
    if (this.packing() || !this.about().title.trim()) return;
    this.packing.set(true);
    try {
      const blob = await this.exporting.pack(this.about(), this.withSounds() ? this.sounds : []);
      if (blob.size > MAX_SCENARIO_BYTES) {
        const size = formatSnapshotByteSize(blob.size);
        this.snackbar.show(this.t('feature.scenarioPack.round.tooLarge', { size }));
        return;
      }
      downloadBlob(blob, `${fileNameOf(this.about().title)}.zip`);
    } finally {
      this.packing.set(false);
    }
  }

  protected async tryPlace(): Promise<void> {
    if (this.trying() || !this.page) return;
    this.trying.set(true);
    this.link.set('');
    this.problem.set(null);
    try {
      const { origin, pathname } = this.page.location;
      const placed = await this.exporting.linkTo(this.place(), origin + pathname);
      if ('link' in placed) this.link.set(placed.link);
      else this.problem.set(placed.problem);
    } finally {
      this.trying.set(false);
    }
  }

  protected async copyLink(): Promise<void> {
    if (await this.clipboard.copy(this.link())) this.snackbar.show(this.t('feature.scenarioPack.round.copied'));
  }

  private heldBefore(): ScenarioAbout | null {
    const held = readLocal(STORAGE_KEYS.scenarioAbout);
    return held ? readScenarioAbout(held) : null;
  }
}

/** A title as a file may be named, without what a system keeps out of names. */
function fileNameOf(title: string): string {
  return title.trim().replace(/[\\/:*?"<>|\s]+/g, '_');
}
