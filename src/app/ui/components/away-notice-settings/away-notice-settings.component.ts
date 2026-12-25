import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { BrowserNoticeService } from '@axe/application/ui/browser-notice.service';
import { AWAY_NOTICE_KINDS } from '@axe/domain/ui/away-notice';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What the reader is told of while they look elsewhere: the count in the title, the browser's notices
 * and what those are for. The browser is asked for leave as its notices are first turned on, and where
 * it refused, or has none to show, that is said in their place.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-away-notice-settings',
  templateUrl: './away-notice-settings.component.html',
  imports: [TranslocoModule],
  host: { class: 'flex flex-col' },
})
export class UiAwayNoticeSettingsComponent {
  protected readonly preference = inject(AwayNoticePreferenceService);
  protected readonly notices = inject(BrowserNoticeService);

  protected readonly kinds = AWAY_NOTICE_KINDS;

  /** Turns the browser's notices on, once it gives leave, or off. */
  protected async turnBrowser(on: boolean): Promise<void> {
    this.preference.setBrowser(on);
    if (on && !(await this.notices.request())) this.preference.setBrowser(false);
  }
}
