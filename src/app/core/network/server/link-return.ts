/**
 * Hears the signs that a link lost may be had again, and that a link that looks open may have gone
 * meanwhile: the network coming back, and the page shown again after it was hidden or kept aside, as
 * a phone does with a page while it sleeps.
 */
export class LinkReturn {
  private stopHearing: (() => void) | null = null;

  /** Calls back at each such sign until {@link end}; hearing already, or without a window, it starts nothing. */
  start(back: () => void): void {
    if (this.stopHearing || typeof window === 'undefined') return;
    const shown = () => {
      if (document.visibilityState === 'visible') back();
    };
    window.addEventListener('online', back);
    window.addEventListener('pageshow', back);
    document.addEventListener('visibilitychange', shown);
    this.stopHearing = () => {
      window.removeEventListener('online', back);
      window.removeEventListener('pageshow', back);
      document.removeEventListener('visibilitychange', shown);
    };
  }

  /** Stops hearing. */
  end(): void {
    this.stopHearing?.();
    this.stopHearing = null;
  }
}
