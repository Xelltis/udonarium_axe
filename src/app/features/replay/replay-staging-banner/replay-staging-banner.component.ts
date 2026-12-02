import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { ReplayStagingService } from '@axe/application/replay/replay-staging.service';
import { AUTHORITY_PEER_ID } from '@axe/core/network/server/server-protocol';
import { characterOfHolder } from '@axe/domain/card/hand-location';
import { findActorAt, findTargetAt, type ReplayManifest } from '@axe/domain/replay/replay-event';
import { ReplayEditorService } from '@axe/features/replay/replay-editor.service';
import { replayLineParams, type ReplayLogLine, toReplayLogLine } from '@axe/features/replay/replay-log-line';
import { TranslocoModule } from '@jsverse/transloco';

const EMPTY_DICTIONARY: Pick<ReplayManifest, 'actors' | 'targets'> = { actors: [], targets: [] };

@Component({
  selector: 'replay-staging-banner',
  templateUrl: './replay-staging-banner.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TranslocoModule],
})
export class ReplayStagingBannerComponent {
  private readonly staging = inject(ReplayStagingService);
  private readonly editor = inject(ReplayEditorService);
  private readonly playback = inject(ReplayPlaybackService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);

  protected readonly isStaging = this.staging.isStaging;
  protected readonly captured = this.staging.captured;
  protected readonly actorId = this.staging.actorId;

  protected readonly actors = computed(() => {
    const manifest = this.playback.manifest();
    const seen = new Map<string, string>();
    for (const actor of manifest?.actors ?? []) seen.set(actor.userId, actor.name || actor.userId);
    for (const event of this.playback.events()) if (!seen.has(event.actorId)) seen.set(event.actorId, event.actorId);
    seen.delete(AUTHORITY_PEER_ID);
    return [...seen].map(([userId, name]) => ({ userId, name }));
  });

  protected readonly lines = computed(() => {
    const recorded = this.playback.manifest() ?? EMPTY_DICTIONARY;
    const staged = this.staging
      .stagedTargets()
      .filter((target) => !findTargetAt(recorded, target.identifier, Infinity));
    const manifest = { ...recorded, targets: [...recorded.targets, ...staged] };
    return this.captured()
      .slice(-4)
      .map((event) => ({
        seq: event.seq,
        line: toReplayLogLine(event, {
          actorName: (userId) => findActorAt(manifest, userId, Infinity)?.name || userId,
          targetName: (identifier) => findTargetAt(manifest, identifier, Infinity)?.name || identifier,
          holderName: (holder) => {
            const character = characterOfHolder(holder);
            const named =
              character === null
                ? findActorAt(manifest, holder, Infinity)
                : findTargetAt(manifest, character, Infinity);
            return named?.name || '';
          },
          kindOf: (identifier) => findTargetAt(manifest, identifier, Infinity)?.aliasName ?? '',
        }),
      }));
  });

  protected lineParams(line: ReplayLogLine): Record<string, string | number> {
    return replayLineParams(line, this.t, this.language.currentLang());
  }

  protected setActorId(actorId: string): void {
    this.staging.setActorId(actorId);
  }

  protected async accept(): Promise<void> {
    this.playback.addTargets(this.staging.stagedTargets());
    const captured = this.staging.take();
    this.editor.insertManyAfter(this.staging.afterSeq(), this.staging.insertIndex(), captured);
    await this.playback.showBoardAfresh();
  }

  protected async discard(): Promise<void> {
    this.staging.discard();
    await this.playback.showBoardAfresh();
  }
}
