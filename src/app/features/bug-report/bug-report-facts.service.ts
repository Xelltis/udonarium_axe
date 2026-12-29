import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { keptFaults } from '@axe/core/logging/fault-log';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { type BrowserHints, browserWords } from '@axe/domain/fault-report/browser-words';
import type { ReportFact } from '@axe/domain/fault-report/fault-report';
import { withoutPrivateWords } from '@axe/domain/fault-report/private-words';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { roleLabelKey } from '@axe/domain/peer/peer-role';
import { TranslocoService } from '@jsverse/transloco';
import { version as APP_VERSION } from '@pkg';

/** How many of the newest faults a report carries. */
export const REPORTED_FAULTS = 20;

type HintingNavigator = Navigator & {
  readonly userAgentData?: {
    readonly platform?: string;
    getHighEntropyValues?(names: readonly string[]): Promise<{ readonly platformVersion?: string }>;
  };
};

/**
 * What a report says of itself: the version, how this seat is linked, what it is shown with and the faults of this
 * page. Nothing in it names the room, anyone in it or anything on the table.
 */
@Injectable({ providedIn: 'root' })
export class BugReportFactsService {
  private readonly objectStore = inject(ObjectStore);
  private readonly table = inject(Table3dService);
  private readonly transloco = inject(TranslocoService);
  private readonly t = inject(TRANSLATE_FN);

  /** The facts of this page and this seat as they stand. */
  async facts(): Promise<ReportFact[]> {
    const browser = browserWords(navigator.userAgent, await this.browserHints());
    const screen = `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x`;
    return [
      { field: 'version', label: this.label('version'), value: APP_VERSION },
      { field: 'peers', label: this.label('connection'), value: this.connection() },
      { field: 'env', label: this.label('browser'), value: browser },
      { field: 'env', label: this.label('screen'), value: `${screen}・${this.table.backend() ?? '—'}` },
      { field: 'env', label: this.label('language'), value: this.transloco.getActiveLang() },
    ];
  }

  /** The newest faults of this page, oldest first, each on the time it came with nothing private left in it. */
  faults(): string[] {
    const names = this.names();
    return keptFaults()
      .slice(-REPORTED_FAULTS)
      .map(({ at, level, text }) => `${clockOf(at)} ${level} ${withoutPrivateWords(text, names)}`);
  }

  private label(fact: 'version' | 'connection' | 'browser' | 'screen' | 'language'): string {
    return this.t(`feature.bugReport.fact.${fact}`);
  }

  private connection(): string {
    if (!Network.peer.isRoom) return this.t('feature.bugReport.alone');
    const through = this.t(`feature.bugReport.transport.${Network.transport}`);
    const seats = this.t('feature.bugReport.seats', { count: Network.peers.length + 1 });
    return [through, this.t(roleLabelKey(PeerCursor.myRole)), seats].join('・');
  }

  /** Everything here that goes by a name somebody gave it: the room, the people, and what is on and off the table. */
  private names(): string[] {
    const named = this.objectStore.getObjects().map((object) => (object as { name?: unknown }).name);
    return [Network.peer.roomName, ...named].filter((name): name is string => typeof name === 'string');
  }

  private async browserHints(): Promise<BrowserHints> {
    const data = (navigator as HintingNavigator).userAgentData;
    try {
      const more = await data?.getHighEntropyValues?.(['platformVersion']);
      return { platform: data?.platform, platformVersion: more?.platformVersion };
    } catch {
      return {};
    }
  }
}

function clockOf(at: number): string {
  const time = new Date(at);
  return [time.getHours(), time.getMinutes(), time.getSeconds()].map((part) => `${part}`.padStart(2, '0')).join(':');
}
