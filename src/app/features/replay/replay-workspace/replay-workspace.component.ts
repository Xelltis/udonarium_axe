import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ReplayLibraryService } from '@axe/application/replay/replay-library.service';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { ReplayStagingService } from '@axe/application/replay/replay-staging.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { formatSnapshotSavedAt } from '@axe/core/util/snapshot-format';
import { earliestReplaySeq } from '@axe/domain/replay/replay-edit';
import { ReplayDigestPanelComponent } from '@axe/features/replay/replay-digest-panel/replay-digest-panel.component';
import { ReplayEditorService } from '@axe/features/replay/replay-editor.service';
import { ReplayScriptPanelComponent } from '@axe/features/replay/replay-script-panel/replay-script-panel.component';
import { ReplayVideoPanelComponent } from '@axe/features/replay/replay-video-panel/replay-video-panel.component';
import { ReplayVideoPreviewComponent } from '@axe/features/replay/replay-video-preview/replay-video-preview.component';
import { ReplayWatchPanelComponent } from '@axe/features/replay/replay-watch-panel/replay-watch-panel.component';
import { ReplayEntryListComponent } from '@axe/features/replay/replay-workspace/replay-entry-list.component';
import { ReplayRecordingListComponent } from '@axe/features/replay/replay-workspace/replay-recording-list.component';
import { ReplayStageComponent } from '@axe/features/replay/replay-workspace/replay-stage.component';
import { askPanelNarrowBelow } from '@axe/ui/components/ui-panel/panel-body';
import { StaysInViewDirective } from '@axe/ui/directives/stays-in-view.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** How wide the scene and the list of what happened need to stand side by side, in px; in less, one stands over the other. */
const SIDE_BY_SIDE_PX = 660;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'replay-workspace',
  host: { '(keydown)': 'onKeydown($event)', tabindex: '0' },
  templateUrl: './replay-workspace.component.html',
  imports: [
    TextTooltipDirective,
    TranslocoModule,
    ReplayRecordingListComponent,
    ReplayStageComponent,
    ReplayEntryListComponent,
    ReplayDigestPanelComponent,
    ReplayScriptPanelComponent,
    ReplayVideoPanelComponent,
    ReplayVideoPreviewComponent,
    ReplayWatchPanelComponent,
    StaysInViewDirective,
  ],
})
export class ReplayWorkspaceComponent {
  private readonly playback = inject(ReplayPlaybackService);
  private readonly editor = inject(ReplayEditorService);
  private readonly recorder = inject(ReplayRecorderService);
  private readonly staging = inject(ReplayStagingService);
  private readonly library = inject(ReplayLibraryService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly t = inject(TRANSLATE_FN);
  private readonly snackbar = inject(SnackbarService);

  protected readonly isOpen = this.playback.isOpen;
  protected readonly isRecording = this.recorder.isRecording;
  protected readonly isEditing = this.editor.isEditing;
  protected readonly isDirty = this.editor.isDirty;
  protected readonly isSaving = this.editor.isSaving;
  protected readonly canUndo = this.editor.canUndo;
  protected readonly isStaging = this.staging.isStaging;
  /**
   * Whether the left column shows the summary of the recording. Closing a recording goes back to
   * the playback view, the preview with it, so the next one does not open on the summary.
   */
  protected readonly isDigestOpen = linkedSignal({ source: this.isOpen, computation: () => false });
  /** Whether the left column shows the video as it will be written, rather than the playback controls. */
  protected readonly isPreviewOpen = linkedSignal({ source: this.isOpen, computation: () => false });
  /** Whether the list of recordings is open over the workspace, for choosing another. */
  protected readonly isChooserOpen = signal(false);

  /** The recording open, named by when it began and where. */
  protected readonly openedLabel = computed(() => {
    const id = this.playback.recordingId();
    const meta = this.recorder.recordings().find((recording) => recording.id === id);
    if (!meta) return this.t('feature.replay.player.choose');
    const room = meta.roomName || this.t('feature.replay.panel.soloRoom');
    return `${formatSnapshotSavedAt(meta.startedAt)} ・ ${room}`;
  });

  constructor() {
    askPanelNarrowBelow(() => SIDE_BY_SIDE_PX);
    this.destroyRef.onDestroy(() => {
      this.editor.cancel();
      void this.playback.close();
    });
    // Choosing a recording from the list is what closes it.
    effect(() => {
      this.playback.recordingId();
      untracked(() => this.isChooserOpen.set(false));
    });
  }

  protected toggleChooser(): void {
    this.isChooserOpen.update((open) => !open);
  }

  protected toggleDigest(): void {
    // The summary has no transport, and playback left running behind it could not be stopped.
    if (!this.isDigestOpen()) this.playback.stopAutoPlay();
    this.isPreviewOpen.set(false);
    this.isDigestOpen.update((open) => !open);
  }

  /** Shows the video as it will be written in the left column, or the playback controls again. */
  protected togglePreview(): void {
    if (!this.isPreviewOpen()) this.playback.stopAutoPlay();
    this.isDigestOpen.set(false);
    this.isPreviewOpen.update((open) => !open);
  }

  protected get canEdit(): boolean {
    return this.rolePermission.canEditTabletop();
  }

  protected beginEditing(): void {
    if (!this.canEdit) return;
    this.editor.begin(this.playback.events());
  }

  /**
   * Throws every edit away and stops editing, and with it a scene being acted out to go in, which
   * would have no edit left to go into. Nothing is thrown away while the edits are being saved.
   */
  protected cancelEditing(): void {
    if (this.isSaving()) return;
    if (this.staging.isStaging()) {
      this.staging.discard();
      void this.playback.showBoardAfresh();
    }
    this.editor.cancel();
  }

  protected revertEditing(): void {
    this.editor.revert();
  }

  protected undo(): void {
    this.editor.undo();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.isEditing()) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    this.undo();
  }

  /** Stops the recording under way, as the recorder's own mark on the screen does. */
  protected async stopRecording(): Promise<void> {
    if (this.canEdit) await this.recorder.stop();
  }

  /**
   * Saves the edits as a recording of their own and opens it, unless another recording was opened
   * meanwhile. Nothing is saved while a scene is being acted out, which would be left out and thrown
   * away as the saved one opens.
   */
  protected async saveEdits(): Promise<void> {
    if (this.isStaging()) return;
    const id = this.playback.recordingId();
    const manifest = this.playback.manifest();
    const edited = this.editor.edited();
    if (id == null || !manifest || edited.length < 1) return;

    const events = this.playback.events();
    const derived = await this.editor.saveAsDerived(
      manifest,
      () => this.library.boardBefore(id, earliestReplaySeq(this.editor.edited()), events),
      id
    );
    if (derived == null) {
      this.snackbar.show(this.t('feature.replay.editor.saveFailed'));
      return;
    }
    await this.recorder.refresh();
    if (this.playback.recordingId() !== id) return;
    await this.playback.open(derived);
  }
}
