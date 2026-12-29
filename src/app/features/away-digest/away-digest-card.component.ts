import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AwayDigestStateService } from '@axe/application/away/away-digest-state.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TranslocoModule } from '@jsverse/transloco';

/** What went on at the table while the reader was away, on one card, with a way to read on from where they were. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'away-digest-card',
  templateUrl: './away-digest-card.component.html',
  imports: [TranslocoModule],
})
export class AwayDigestCardComponent {
  private readonly state = inject(AwayDigestStateService);
  private readonly language = inject(LanguageService);
  private readonly uiSignal = inject(UiSignalService);
  private readonly roomPanels = inject(RoomPanelService);

  protected readonly digest = this.state.digest;
  protected readonly since = computed(() => {
    const at = this.digest()?.since;
    if (!at) return '';
    return new Intl.DateTimeFormat(this.language.currentLang(), {
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(at);
  });
  protected readonly counts = computed(() => {
    const digest = this.digest();
    if (!digest) return [];
    return (['lines', 'rolls', 'whispers'] as const)
      .map((what) => ({ what, count: digest[what] }))
      .filter(({ count }) => count > 0);
  });

  protected close(): void {
    this.state.tell(null);
  }

  /** Brings the chat forward on the first line the reader has not seen. */
  protected readOn(): void {
    const line = this.digest()?.firstLine;
    if (line) this.uiSignal.requestChatOpen(line);
    this.roomPanels.show('chatWindow');
    this.close();
  }
}
