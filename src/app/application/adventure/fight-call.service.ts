import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AudioCache } from '@axe/core/storage/audio-cache';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { PresetSound } from '@axe/domain/media/sound-effect';

/** How long the start of a fight is told of over the table, before the first turn is taken. */
export const FIGHT_TOLD_MS = 2100;

/** Those of one kind who stand against the party: what they look like, what they go by, and how many there are. */
export interface CalledFoes {
  /** The address of their picture, or an empty string where they have none. */
  readonly picture: string;
  readonly name: string;
  readonly count: number;
}

/** The two sides of a fight, for those who are told of it to see who meets whom. */
export interface FightSides {
  /** The pictures of the party, whoever goes ahead first. */
  readonly heroes: readonly string[];
  /** Their foes by kind, the mightiest first. */
  readonly foes: readonly CalledFoes[];
}

/** A fight neither side of which is known. */
const NOBODY: FightSides = { heroes: [], foes: [] };

/**
 * The start of a fight, told of over the table of every seat that saw it begin. Kept apart from what
 * sees it begin, so that a room on no adventure takes on nothing of that to ask whether one has.
 */
@Injectable({ providedIn: 'root' })
export class FightCallService {
  private readonly sounds = inject(AudioStorage);
  private readonly isCalling = signal(false);
  private readonly isNear = signal(false);
  private readonly isAmbush = signal(false);
  private readonly isSprung = signal(false);
  private readonly whoMeet = signal(NOBODY);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** Whether a fight has just begun. */
  readonly calling = this.isCalling.asReadonly();

  /** Whether the one that has begun did so with the party striking first. */
  readonly ambush = this.isAmbush.asReadonly();

  /** Whether it did so with foes lying in wait springing out at the party. */
  readonly sprung = this.isSprung.asReadonly();

  /** Who meets whom in it. */
  readonly sides = this.whoMeet.asReadonly();

  /** Whether one may begin any moment, for what tells of it to be read before it does. */
  readonly near = this.isNear.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Has what tells of a fight read before one begins. */
  expect(isNear: boolean): void {
    if (isNear && !this.isNear()) this.readSting();
    this.isNear.set(isNear);
  }

  /**
   * Tells of a fight that has just begun between two sides, as a strike out of nowhere where it was one, by
   * the party or at them.
   */
  call({
    ambush = false,
    sprung = false,
    sides = NOBODY,
  }: { ambush?: boolean; sprung?: boolean; sides?: FightSides } = {}): void {
    this.stop();
    this.isAmbush.set(ambush);
    this.isSprung.set(sprung);
    this.whoMeet.set(sides);
    this.isCalling.set(true);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.isCalling.set(false);
    }, FIGHT_TOLD_MS);
  }

  /** Fetches the sounds it is told of with, for either to be heard in time the first time too. */
  private readSting(): void {
    for (const identifier of [PresetSound.battleStart, PresetSound.battleAmbushed]) {
      const sting = this.sounds.get(identifier);
      if (sting) AudioCache.streamUrlOf(sting);
    }
  }

  private stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
