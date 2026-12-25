import { DOCUMENT } from '@angular/common';
import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AwayService } from '@axe/application/ui/away.service';
import { titleWithUnseen } from '@axe/domain/ui/away-notice';

/** The dot put on the page's little picture, over the foot of its viewBox of 1003 by 1015 on the right. */
const UNSEEN_DOT = '<circle cx="755" cy="765" r="230" fill="#e5484d" stroke="#fff" stroke-width="50"/>';

/**
 * Counts what came while the reader looked elsewhere in the title of the page, as `(3) Udonarium Axe`,
 * with a dot on its little picture, and takes both off as the reader comes back.
 */
@Injectable({ providedIn: 'root' })
export class UnseenTitleService {
  private readonly document = inject(DOCUMENT);
  private readonly away = inject(AwayService);
  private readonly unseen = signal(0);
  /** The title of the page with nothing unseen, read as the first line comes, once the app has set it. */
  private plainTitle: string | null = null;
  private plainIcon: string | null = null;
  private dottedIcon: string | null = null;

  constructor() {
    effect(() => {
      if (!this.away.away()) this.unseen.set(0);
    });
    effect(() => {
      const unseen = this.unseen();
      untracked(() => this.write(unseen));
    });
  }

  /** Counts one more thing the reader has not seen; nothing while they are looking. */
  note(): void {
    if (this.away.away()) this.unseen.update((count) => count + 1);
  }

  private write(unseen: number): void {
    if (unseen < 1 && this.plainTitle === null) return;
    this.plainTitle ??= this.document.title;
    this.document.title = titleWithUnseen(this.plainTitle, unseen);
    void this.drawIcon();
  }

  /** Draws the dot, or takes it off, as the count stands once the picture is at hand. */
  private async drawIcon(): Promise<void> {
    const link = this.document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) return;
    this.plainIcon ??= link.href;
    if (this.unseen() > 0) this.dottedIcon ??= await dotted(this.plainIcon);
    const icon = this.unseen() > 0 && this.dottedIcon ? this.dottedIcon : this.plainIcon;
    if (link.href !== icon) link.href = icon;
  }
}

/** A drawing with the dot over it, as an address of its own; null where it could not be fetched. */
async function dotted(icon: string): Promise<string | null> {
  try {
    const drawn = await (await fetch(icon)).text();
    const end = drawn.lastIndexOf('</svg>');
    if (end < 0) return null;
    return `data:image/svg+xml,${encodeURIComponent(drawn.slice(0, end) + UNSEEN_DOT + drawn.slice(end))}`;
  } catch {
    return null;
  }
}
