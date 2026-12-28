import { effect, Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

export interface WidgetVisibility {
  readonly clock: boolean;
  readonly gameClock: boolean;
  readonly compass: boolean;
  readonly miniPlayer: boolean;
  readonly connectionQuality: boolean;
  readonly recording: boolean;
  readonly renderStats: boolean;
  readonly hotbar: boolean;
  readonly plToolbar: boolean;
  readonly gmToolbar: boolean;
  readonly placeDock: boolean;
  readonly turnBar: boolean;
  readonly progressClocks: boolean;
  readonly seatView: boolean;
}

const DEFAULT_VISIBILITY: WidgetVisibility = {
  clock: false,
  gameClock: true,
  compass: false,
  miniPlayer: true,
  connectionQuality: false,
  recording: true,
  renderStats: false,
  hotbar: false,
  plToolbar: true,
  gmToolbar: true,
  placeDock: true,
  turnBar: true,
  progressClocks: true,
  seatView: true,
};

/**
 * Which review of the defaults the widgets shown are saved under. A state saved under an earlier one
 * takes what the reviews since changed, once: from review 1 the game clock is shown from the start,
 * as the sky over the table follows it, and a seat saved before then is shown it once, which it may
 * hide again.
 */
const DEFAULTS_REVIEW = 1;

/**
 * Reads which widgets are shown from storage text, taking the default for any field missing or
 * mistyped and for text that cannot be read, and what the reviews of the defaults since it was saved
 * changed.
 */
export function parseWidgetVisibility(raw: string | null): WidgetVisibility {
  if (!raw) return DEFAULT_VISIBILITY;
  try {
    const parsed = JSON.parse(raw) as Partial<WidgetVisibility> & { readonly review?: unknown };
    const review = typeof parsed.review === 'number' ? parsed.review : 0;
    return {
      clock: typeof parsed.clock === 'boolean' ? parsed.clock : DEFAULT_VISIBILITY.clock,
      gameClock: review >= 1 && typeof parsed.gameClock === 'boolean' ? parsed.gameClock : DEFAULT_VISIBILITY.gameClock,
      compass: typeof parsed.compass === 'boolean' ? parsed.compass : DEFAULT_VISIBILITY.compass,
      miniPlayer: typeof parsed.miniPlayer === 'boolean' ? parsed.miniPlayer : DEFAULT_VISIBILITY.miniPlayer,
      connectionQuality:
        typeof parsed.connectionQuality === 'boolean' ? parsed.connectionQuality : DEFAULT_VISIBILITY.connectionQuality,
      recording: typeof parsed.recording === 'boolean' ? parsed.recording : DEFAULT_VISIBILITY.recording,
      renderStats: typeof parsed.renderStats === 'boolean' ? parsed.renderStats : DEFAULT_VISIBILITY.renderStats,
      hotbar: typeof parsed.hotbar === 'boolean' ? parsed.hotbar : DEFAULT_VISIBILITY.hotbar,
      plToolbar: typeof parsed.plToolbar === 'boolean' ? parsed.plToolbar : DEFAULT_VISIBILITY.plToolbar,
      gmToolbar: typeof parsed.gmToolbar === 'boolean' ? parsed.gmToolbar : DEFAULT_VISIBILITY.gmToolbar,
      placeDock: typeof parsed.placeDock === 'boolean' ? parsed.placeDock : DEFAULT_VISIBILITY.placeDock,
      turnBar: typeof parsed.turnBar === 'boolean' ? parsed.turnBar : DEFAULT_VISIBILITY.turnBar,
      progressClocks:
        typeof parsed.progressClocks === 'boolean' ? parsed.progressClocks : DEFAULT_VISIBILITY.progressClocks,
      seatView: typeof parsed.seatView === 'boolean' ? parsed.seatView : DEFAULT_VISIBILITY.seatView,
    };
  } catch {
    return DEFAULT_VISIBILITY;
  }
}

@Injectable({ providedIn: 'root' })
export class WidgetVisibilityService {
  private readonly restored = parseWidgetVisibility(readLocal(STORAGE_KEYS.widgets));

  readonly clock = signal(this.restored.clock);
  readonly gameClock = signal(this.restored.gameClock);
  readonly compass = signal(this.restored.compass);
  readonly miniPlayer = signal(this.restored.miniPlayer);
  readonly connectionQuality = signal(this.restored.connectionQuality);
  readonly recording = signal(this.restored.recording);
  readonly renderStats = signal(this.restored.renderStats);
  readonly hotbar = signal(this.restored.hotbar);
  readonly plToolbar = signal(this.restored.plToolbar);
  readonly gmToolbar = signal(this.restored.gmToolbar);
  readonly placeDock = signal(this.restored.placeDock);
  readonly turnBar = signal(this.restored.turnBar);
  /** Whether the clocks of progress are shown while there are any for this seat to see. */
  readonly progressClocks = signal(this.restored.progressClocks);
  /** Whether the switch of how this seat looks at the table is shown. */
  readonly seatView = signal(this.restored.seatView);

  constructor() {
    effect(() => {
      const state: WidgetVisibility = {
        clock: this.clock(),
        gameClock: this.gameClock(),
        compass: this.compass(),
        miniPlayer: this.miniPlayer(),
        connectionQuality: this.connectionQuality(),
        recording: this.recording(),
        renderStats: this.renderStats(),
        hotbar: this.hotbar(),
        plToolbar: this.plToolbar(),
        gmToolbar: this.gmToolbar(),
        placeDock: this.placeDock(),
        turnBar: this.turnBar(),
        progressClocks: this.progressClocks(),
        seatView: this.seatView(),
      };
      writeLocal(STORAGE_KEYS.widgets, JSON.stringify({ ...state, review: DEFAULTS_REVIEW }));
    });
  }

  /** Shows or hides the clock widget. Remembered in this browser. */
  toggleClock(): void {
    this.clock.update((visible) => !visible);
  }

  /** Shows or hides the time the room keeps in its story. Remembered in this browser. */
  toggleGameClock(): void {
    this.gameClock.update((visible) => !visible);
  }

  /** Shows or hides the compass. Remembered in this browser. */
  toggleCompass(): void {
    this.compass.update((visible) => !visible);
  }

  /** Shows or hides the mini music player. Remembered in this browser. */
  toggleMiniPlayer(): void {
    this.miniPlayer.update((visible) => !visible);
  }

  /** Shows or hides the connection quality widget. Remembered in this browser. */
  toggleConnectionQuality(): void {
    this.connectionQuality.update((visible) => !visible);
  }

  /** Shows or hides the session recording indicator. Remembered in this browser. */
  toggleRecording(): void {
    this.recording.update((visible) => !visible);
  }

  /** Shows or hides the render stats widget. Remembered in this browser. */
  toggleRenderStats(): void {
    this.renderStats.update((visible) => !visible);
  }

  /** Shows or hides the hotbar. Remembered in this browser. */
  toggleHotbar(): void {
    this.hotbar.update((visible) => !visible);
  }

  /** Shows or hides the player's toolbar. Remembered in this browser. */
  togglePlToolbar(): void {
    this.plToolbar.update((visible) => !visible);
  }

  /** Shows or hides the game master's toolbar. Remembered in this browser. */
  toggleGmToolbar(): void {
    this.gmToolbar.update((visible) => !visible);
  }

  /** Shows or hides the dock of things to place. Remembered in this browser. */
  togglePlaceDock(): void {
    this.placeDock.update((visible) => !visible);
  }

  /** Shows or hides the line of whose turns come, which is drawn while the turn order runs. Remembered in this browser. */
  toggleTurnBar(): void {
    this.turnBar.update((visible) => !visible);
  }

  /** Shows or hides the switch of how this seat looks at the table. Remembered in this browser. */
  toggleSeatView(): void {
    this.seatView.update((visible) => !visible);
  }
}
