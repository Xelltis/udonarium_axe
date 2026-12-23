import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { diceRolled$, lineSaid$, lineToHear$, LineToHearEvent, type SaidTrail } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import type { SwitchHearingService } from '@axe/features/tabletop/board-switch/switch-hearing.service';

const NO_TRAIL: SaidTrail = { chain: [], presser: '', seat: '' };

/** How many of the lines the switches had said keep whose doing they are, for the dice still to answer them. */
const TRAILS_KEPT = 200;

/**
 * Hands the switches that listen each line said at this seat and each roll this seat is answered, and,
 * at a master's seat, those another seat asks it to hear (`SwitchHearingService`, fetched the first time
 * there may be a switch to hear one). A line is handed on by the seat that said it alone, so that a room
 * of five does what the switch does once; what comes in from the room, from a file or in a recording
 * being watched is not said here, and is never heard.
 */
@Injectable({ providedIn: 'root' })
export class SwitchHeardEventHandlerService {
  private readonly injector = inject(Injector);
  private readonly objectStore = inject(ObjectStore);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly trails = new Map<string, SaidTrail>();
  private loading: Promise<SwitchHearingService | null> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    lineSaid$.subscribe(({ messageIdentifier, trail }) => {
      if (trail) this.keep(messageIdentifier, trail);
      this.hear({ line: messageIdentifier, rolled: '', trail: trail ?? NO_TRAIL });
    }, destroyRef);
    diceRolled$.subscribe(({ sourceMessageIdentifier, resultMessageIdentifier }) => {
      const trail = this.trails.get(sourceMessageIdentifier) ?? NO_TRAIL;
      this.hear({ line: resultMessageIdentifier, rolled: sourceMessageIdentifier, trail });
    }, destroyRef);
    lineToHear$.subscribe((asked) => void this.load().then((hearing) => hearing?.hearFor(asked)), destroyRef);
  }

  private keep(line: string, trail: SaidTrail): void {
    this.trails.set(line, trail);
    const [oldest] = this.trails.keys();
    if (this.trails.size > TRAILS_KEPT) this.trails.delete(oldest);
  }

  private hear(said: LineToHearEvent): void {
    if (isNetworkIsolated() || !this.mayBeHeard()) return;
    void this.load().then((hearing) => hearing?.hearHere(said));
  }

  /** Whether some switch may listen: one here written with words, or, on a room server, one kept from this seat. */
  private mayBeHeard(): boolean {
    return (
      Network.authorityPeerId !== null ||
      this.objectStore.getObjects<BoardSwitch>(BoardSwitch).some((held) => held.definition.includes('"heard"'))
    );
  }

  private load(): Promise<SwitchHearingService | null> {
    return (this.loading ??= trackLazyLoad(import('@axe/features/tabletop/board-switch/switch-hearing.service')).then(
      (m) => this.injector.get(m.SwitchHearingService),
      () => {
        this.loading = null;
        this.loadFailureNotice();
        return null;
      }
    ));
  }
}
