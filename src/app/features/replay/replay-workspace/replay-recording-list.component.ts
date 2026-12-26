import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ReplayLibraryService } from '@axe/application/replay/replay-library.service';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { VoiceSlotsService } from '@axe/application/voice/voice-slots.service';
import type { ReplayRecordingMeta } from '@axe/core/storage/replay-log-store';
import { formatSnapshotByteSize, formatSnapshotSavedAt } from '@axe/core/util/snapshot-format';
import { ReplayEditorService } from '@axe/features/replay/replay-editor.service';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'replay-recording-list',
  templateUrl: './replay-recording-list.component.html',
  imports: [KeyPressDirective, NgComponentOutlet, TranslocoModule, UiEmptyActionComponent, UiEmptyStateComponent],
})
export class ReplayRecordingListComponent {
  private readonly recorder = inject(ReplayRecorderService);
  private readonly library = inject(ReplayLibraryService);
  private readonly playback = inject(ReplayPlaybackService);
  private readonly editor = inject(ReplayEditorService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly confirm = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  protected readonly voiceSlots = inject(VoiceSlotsService);

  protected readonly recordings = this.recorder.recordings;
  protected readonly isBusy = this.library.isBusy;
  protected readonly isRecording = this.recorder.isRecording;
  protected readonly isHeld = this.playback.isBoardMode;
  protected readonly openedId = this.playback.recordingId;
  /** The recording being read as it opens, which its row says, with how far the reading has got. */
  protected readonly openingId = this.playback.openingId;
  protected readonly openingPercent = computed(() => Math.floor(this.playback.openingProgress() * 100));
  protected readonly withAssets = signal(true);

  protected readonly isEmpty = computed(() => this.recordings().length < 1);

  constructor() {
    void this.recorder.refresh();
  }

  protected get canEdit(): boolean {
    return this.rolePermission.canEditTabletop();
  }

  /** Starts recording the room, as the recorder's own mark on the screen does. */
  protected async start(): Promise<void> {
    if (this.canEdit && !this.isRecording() && !this.isHeld()) await this.recorder.start();
  }

  protected startedAtLabel(meta: ReplayRecordingMeta): string {
    return formatSnapshotSavedAt(meta.startedAt);
  }

  protected byteSizeLabel(meta: ReplayRecordingMeta): string {
    return formatSnapshotByteSize(meta.byteSize);
  }

  protected isLive(meta: ReplayRecordingMeta): boolean {
    return this.isRecording() && meta.endedAt === null;
  }

  /**
   * Opens a recording, or opens the open one again from its start.
   *
   * While editing, the recording being edited stays as it is, and before another is opened the
   * edits are thrown away, once confirmed when there are any; the list would otherwise go on
   * showing the old recording's edited rows. Nothing is opened while the edits are being saved. One
   * with nothing in it, or nothing yet as it is still being made, opens nothing, and says so.
   */
  protected async open(meta: ReplayRecordingMeta): Promise<void> {
    if (this.editor.isSaving()) return;
    if (this.editor.isEditing()) {
      if (meta.id === this.openedId()) return;
      if (this.editor.isDirty() && !(await this.confirm.ask(this.t('feature.replay.editor.discardConfirm')))) return;
      this.editor.cancel();
    }
    if (await this.playback.open(meta.id)) return;
    const stopped = this.openingId() !== null || this.openedId() !== null;
    if (stopped) return;
    this.snackbar.show(
      this.t(this.isLive(meta) ? 'feature.replay.panel.openedLive' : 'feature.replay.panel.openedEmpty')
    );
  }

  protected toggleAssets(): void {
    this.withAssets.update((value) => !value);
  }

  protected async exportRecording(meta: ReplayRecordingMeta): Promise<void> {
    if (await this.library.export(meta, this.withAssets())) return;
    this.snackbar.show(this.t('feature.replay.panel.exportFailed'));
  }

  protected async importRecording(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if ((await this.library.import(file)) === null) this.snackbar.show(this.t('feature.replay.panel.importFailed'));
    await this.recorder.refresh();
  }

  protected async remove(meta: ReplayRecordingMeta): Promise<void> {
    if (!this.canEdit) return;
    const asked = await this.confirm.ask({
      message: this.t('feature.replay.panel.removeConfirm', { startedAt: this.startedAtLabel(meta) }),
      okLabel: this.t('common.button.delete'),
      danger: true,
    });
    if (!asked) return;
    if (this.openedId() === meta.id || this.openingId() === meta.id) await this.playback.close();
    await this.recorder.remove(meta.id);
  }
}
