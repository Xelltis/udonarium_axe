import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { loadConfig$ } from '@axe/core/event/domain-events';
import {
  DEFAULT_REPORT_URL,
  type FaultReport,
  isIssueForm,
  reportAddress,
  type ReportFact,
  reportText,
  reportUrlOf,
} from '@axe/domain/fault-report/fault-report';
import { BugReportFactsService } from '@axe/features/bug-report/bug-report-facts.service';
import { TranslocoModule } from '@jsverse/transloco';

/** A line of what is sent along, which the reader may take out of the report. */
interface Line<T> {
  readonly said: T;
  readonly kept: boolean;
}

/**
 * Where the reader writes down what went wrong and sees, line by line, all that is told with it. The app sends
 * nothing itself: the reader opens the form of the repository filled in, or copies the words to send them their own way.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'bug-report-panel',
  templateUrl: './bug-report-panel.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'flex h-full flex-col overflow-hidden' },
})
export class BugReportPanelComponent {
  private readonly gathered = inject(BugReportFactsService);
  private readonly clipboard = inject(ClipboardService);
  private readonly panel = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly what = signal('');
  protected readonly how = signal('');
  protected readonly facts = signal<readonly Line<ReportFact>[]>([]);
  protected readonly faults = signal<readonly Line<string>[]>([]);
  protected readonly copied = signal(false);

  private readonly url = signal<string | null>(DEFAULT_REPORT_URL);

  private readonly report = computed<FaultReport>(() => ({
    what: this.what(),
    how: this.how(),
    facts: keptOf(this.facts()),
    faults: keptOf(this.faults()),
  }));

  /** The page the report goes to with what had to be left out on the way there, or null where only copying is offered. */
  protected readonly address = computed(() => {
    const url = this.url();
    return url === null ? null : reportAddress(url, this.report());
  });
  /** Whether that page has a form this fills in; any other is opened with the words copied to paste into it. */
  protected readonly fillsIn = computed(() => isIssueForm(this.url() ?? ''));
  /** A report that says nothing of what happened is of no use to whoever reads it. */
  protected readonly saysSomething = computed(() => this.what().trim() !== '');

  constructor() {
    this.panel.title = this.t('feature.bugReport.title');
    loadConfig$.subscribe(({ config }) => this.url.set(reportUrlOf(config)), inject(DestroyRef));
    void this.gather();
  }

  /** Looks again at how things stand and which faults there are, for one brought about with the panel open. */
  protected async gather(): Promise<void> {
    this.faults.set(this.gathered.faults().map(lineOf));
    this.facts.set((await this.gathered.facts()).map(lineOf));
  }

  protected keepFact(at: number, kept: boolean): void {
    this.facts.update((lines) => lines.map((line, index) => (index === at ? { ...line, kept } : line)));
  }

  protected keepFault(at: number, kept: boolean): void {
    this.faults.update((lines) => lines.map((line, index) => (index === at ? { ...line, kept } : line)));
  }

  protected async copy(): Promise<void> {
    const words = reportText(this.report(), {
      what: this.t('feature.bugReport.what'),
      how: this.t('feature.bugReport.how'),
      facts: this.t('feature.bugReport.facts'),
      faults: this.t('feature.bugReport.faults'),
    });
    this.copied.set(await this.clipboard.copy(words));
  }

  /** Copies the words as well where the page opened has no field to have them written in. */
  protected leaveFor(): void {
    if (!this.fillsIn()) void this.copy();
  }
}

function lineOf<T>(said: T): Line<T> {
  return { said, kept: true };
}

function keptOf<T>(lines: readonly Line<T>[]): T[] {
  return lines.filter((line) => line.kept).map((line) => line.said);
}
