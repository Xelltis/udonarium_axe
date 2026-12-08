import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import type { ServerFeature } from '@axe/core/network/server/protocol-versions';
import { joinList } from '@axe/core/util/join-list';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What is said under a setting of the limits a room puts on its players and guests about where it
 * does not hold: on a room server too old to keep it, which offers it not at all, and on the screens
 * of the others linked now whose version knows none of the limits, named. Each setting of them shows
 * this under it, as one piece, so the room settings say both alike wherever such a setting is.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-play-limits-notes',
  templateUrl: './play-limits-notes.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class PlayLimitsNotesComponent {
  private readonly serverFeatures = inject(ServerFeaturesService);
  private readonly protocolMarks = inject(ProtocolMarksService);
  private readonly language = inject(LanguageService);

  /** What a room server has to keep for the setting to be offered there. */
  readonly feature = input.required<ServerFeature>();

  /** What the notes are found by, each its own word put after it. */
  readonly testId = input.required<string>();

  /**
   * Whether what holds the room keeps the setting: always among peers, and on a room server once it
   * lets the seat in at a version that does (`ServerFeaturesService.supports`).
   */
  protected readonly taken = computed(() => this.serverFeatures.supports(this.feature()));

  /**
   * The names of the others linked now whose version keeps to none of the limits a room puts on its
   * players and guests, as one phrase; empty where there are none.
   */
  protected readonly olderSeats = computed(() =>
    joinList(
      this.protocolMarks.seatsWithout('playLimitsProtocol').map((cursor) => cursor.name || cursor.userId.slice(0, 6)),
      this.language.currentLang()
    )
  );
}
