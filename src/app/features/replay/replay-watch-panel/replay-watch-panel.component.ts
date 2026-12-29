import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { ReplayWatchWriterService } from '@axe/application/replay/replay-watch-writer.service';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { YokiLinkService } from '@axe/application/yoki/yoki-link.service';
import { Logger } from '@axe/core/logging/logger';
import { downloadBlob } from '@axe/core/util/download-blob';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { replayArchiveName } from '@axe/domain/replay/replay-archive';
import { WATCH_EXTENSION, type WatchRename } from '@axe/domain/replay/watch/watch-file';
import { buildWatchLink } from '@axe/domain/replay/watch/watch-link';
import { ReplayEditorService } from '@axe/features/replay/replay-editor.service';
import { REPLAY_PREVIEW_SIZE, ReplayVideoSettingsService } from '@axe/features/replay/replay-video-settings.service';
import { StaysInViewDirective } from '@axe/ui/directives/stays-in-view.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Writing the recording out to be shown to anybody by a link: which names are told as others, whether its sound goes
 * along, and the link to the file once it was put somewhere.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'replay-watch-panel',
  templateUrl: './replay-watch-panel.component.html',
  imports: [FormsModule, TranslocoModule, StaysInViewDirective],
})
export class ReplayWatchPanelComponent {
  private readonly playback = inject(ReplayPlaybackService);
  private readonly editor = inject(ReplayEditorService);
  private readonly settings = inject(ReplayVideoSettingsService);
  private readonly writer = inject(ReplayWatchWriterService);
  private readonly clipboard = inject(ClipboardService);
  private readonly snackbar = inject(SnackbarService);
  private readonly yoki = inject(YokiLinkService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly isOpen = signal(false);
  protected readonly isRenaming = signal(true);
  protected readonly renames = signal<readonly WatchRename[]>([]);
  protected readonly withSound = signal(false);
  /** How far the writing has got, from 0 to 1; null while nothing is written. */
  protected readonly progress = signal<number | null>(null);
  /** How large the file written last is, in megabytes; empty before one is. */
  protected readonly written = signal('');
  /** The page of Yoki the room was laid out from, whose record of the session takes such an address too. */
  protected readonly there = computed(() => this.yoki.link()?.url ?? '');
  protected readonly address = signal('');
  protected readonly link = computed(() => buildWatchLink(location.href, this.address()));

  constructor() {
    effect(() => {
      const actors = this.playback.manifest()?.actors ?? [];
      const roles = new Map<string, PeerRole>();
      for (const { name, role } of actors) if (name.trim() && !roles.has(name)) roles.set(name, role);
      untracked(() => {
        this.renames.set(namesFor(roles, this.t('feature.replay.watch.guest')));
        this.written.set('');
        this.address.set('');
      });
    });
  }

  protected toggle(): void {
    this.isOpen.update((open) => !open);
  }

  protected rename(from: string, to: string): void {
    this.renames.update((renames) => renames.map((one) => (one.from === from ? { from, to } : one)));
  }

  protected async write(): Promise<void> {
    const id = this.playback.recordingId();
    if (id === null || this.progress() !== null) return;
    const manifest = this.playback.manifest();
    const recording = {
      id,
      roomName: manifest?.roomName ?? '',
      startedAt: manifest?.startedAt ?? 0,
      manifest,
      events: this.editor.isEditing() ? this.editor.edited() : this.playback.events(),
      userId: '',
    };
    this.progress.set(0);
    try {
      const blob = await this.writer.write(
        recording,
        {
          settings: this.settings.settingsAt(REPLAY_PREVIEW_SIZE),
          withSound: this.withSound(),
          renames: this.isRenaming() ? this.renames() : [],
        },
        (share) => this.progress.set(share)
      );
      downloadBlob(blob, `${replayArchiveName(recording)}.${WATCH_EXTENSION}`);
      this.written.set((blob.size / 1048576).toFixed(1));
    } catch (reason) {
      Logger.error('[ReplayWatch] could not write the replay to be shown', reason);
      this.snackbar.show(this.t('feature.replay.watch.failed'));
    } finally {
      this.progress.set(null);
    }
  }

  protected async copy(link: string): Promise<void> {
    const isCopied = await this.clipboard.copy(link);
    this.snackbar.show(this.t(isCopied ? 'feature.replay.watch.copied' : 'feature.replay.watch.notCopied'));
  }
}

/** What each name that was at the table is told as unless its writer says otherwise: by the part they had there. */
function namesFor(roles: ReadonlyMap<string, PeerRole>, guest: string): WatchRename[] {
  const counted = { [PeerRole.GameMaster]: 0, [PeerRole.Player]: 0, [PeerRole.Guest]: 0 };
  const masters = [...roles.values()].filter((role) => role === PeerRole.GameMaster).length;
  return [...roles].map(([from, role]) => {
    const number = ++counted[role];
    if (role === PeerRole.GameMaster) return { from, to: masters > 1 ? `GM${number}` : 'GM' };
    return { from, to: role === PeerRole.Player ? `PL${number}` : `${guest}${number}` };
  });
}
