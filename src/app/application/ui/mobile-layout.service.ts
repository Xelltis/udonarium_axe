import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { clamp } from '@axe/core/util/clamp';

export const MIN_TABLE_RATIO = 0.2;
export const MAX_TABLE_RATIO = 0.85;
/** The share of the screen the table keeps while the chat is raised for a palette in it: a strip to see it by. */
export const RAISED_TABLE_RATIO = 0.13;
export const DEFAULT_TABLE_RATIO = 0.45;

export interface MobileLayoutState {
  readonly prefersDesktop: boolean;
  readonly tableRatio: number;
}

const DEFAULT_STATE: MobileLayoutState = { prefersDesktop: false, tableRatio: DEFAULT_TABLE_RATIO };

/**
 * Keeps the share of the mobile layout given to the table within its bounds. A non-finite ratio
 * gives the default.
 */
export function clampTableRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_TABLE_RATIO;
  return clamp(ratio, MIN_TABLE_RATIO, MAX_TABLE_RATIO);
}

/**
 * Reads the mobile layout state kept in localStorage.
 *
 * Missing or mistyped fields take their defaults, the table ratio is clamped, and text that is not
 * JSON gives the defaults outright.
 */
export function parseMobileLayoutState(raw: string | null): MobileLayoutState {
  if (!raw) return DEFAULT_STATE;
  try {
    const parsed = JSON.parse(raw) as Partial<MobileLayoutState>;
    return {
      prefersDesktop: typeof parsed.prefersDesktop === 'boolean' ? parsed.prefersDesktop : DEFAULT_STATE.prefersDesktop,
      tableRatio: typeof parsed.tableRatio === 'number' ? clampTableRatio(parsed.tableRatio) : DEFAULT_STATE.tableRatio,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

@Injectable({ providedIn: 'root' })
export class MobileLayoutService {
  private readonly document = inject(DOCUMENT);
  private readonly viewport = inject(ViewportService);
  private readonly restored = parseMobileLayoutState(readLocal(STORAGE_KEYS.mobileLayout));

  readonly prefersDesktop = signal(this.restored.prefersDesktop);
  /** The share of the screen the reader gave the table. */
  private readonly givenRatio = signal(this.restored.tableRatio);
  private readonly chatRaised = signal(false);
  /** The share of the screen the table has: what the reader gave it, or a strip while the chat is raised. */
  readonly tableRatio = computed(() => (this.chatRaised() ? RAISED_TABLE_RATIO : this.givenRatio()));

  readonly isActive = computed(() => this.viewport.isCompact() && !this.prefersDesktop());

  constructor() {
    effect(() => {
      this.document.body.classList.toggle('mobile-layout', this.isActive());
    });

    effect(() => {
      this.document.body.classList.toggle('touch-input', this.viewport.isTouch());
    });

    effect(() => {
      const state: MobileLayoutState = {
        prefersDesktop: this.prefersDesktop(),
        tableRatio: this.givenRatio(),
      };
      writeLocal(STORAGE_KEYS.mobileLayout, JSON.stringify(state));
    });
  }

  /** Keeps the desktop layout on a compact screen. Remembered in this browser. */
  useDesktopLayout(): void {
    this.prefersDesktop.set(true);
  }

  /** Goes back to the mobile layout wherever the screen is compact. Remembered in this browser. */
  useMobileLayout(): void {
    this.prefersDesktop.set(false);
  }

  /**
   * Sets how much of the mobile layout the table takes, clamped to its bounds and remembered in
   * this browser.
   */
  setTableRatio(ratio: number): void {
    this.chatRaised.set(false);
    this.givenRatio.set(clampTableRatio(ratio));
  }

  /** Raises the chat as far over the table as it goes, for a palette in it to show as much as it can. */
  raiseChat(): void {
    this.chatRaised.set(true);
  }

  /** Lets the chat raised back down to where the reader had it. */
  lowerChat(): void {
    this.chatRaised.set(false);
  }
}
