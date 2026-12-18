import { computed, DestroyRef, effect, inject, Injectable, InjectionToken, untracked } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { onFirstUserInteraction } from '@axe/core/input/user-interaction-unlock';
import { ObjectStore } from '@axe/core/sync/object-store';
import { runTuneLevel, runTuneOf } from '@axe/domain/adventure/run-music';
import { Jukebox } from '@axe/domain/media/jukebox';
import { roomMix } from '@axe/domain/media/mix-level';
import { type DeckTune, RunMusicDeck } from '@axe/infrastructure/media/run-music-deck';

/** What plays the music of an adventure on this seat: a deck of players, unless a spec hears it otherwise. */
export const RUN_MUSIC_DECK = new InjectionToken<Pick<RunMusicDeck, 'play' | 'retry' | 'dispose'>>('RUN_MUSIC_DECK', {
  providedIn: 'root',
  factory: () => new RunMusicDeck(),
});

/**
 * Plays the music of the adventure the room is on, on every seat of its own from the run as it stands: that
 * of the floor, of a fight and of the band keeping the floor, as `runTuneOf` chooses. It gives way to the
 * room's jukebox for as long as that sounds, and comes back once it falls silent.
 */
@Injectable({ providedIn: 'root' })
export class AdventureMusicService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly run = inject(AdventureRunService).run;
  private readonly deck = inject(RUN_MUSIC_DECK);

  /** Whether the room's jukebox sounds: its track playing, or a jingle over it or over nothing. */
  private readonly isJukeboxSounding = computed(() => {
    this.objectChange.collectionOf(Jukebox.aliasName)();
    this.objectChange.versionOf('Jukebox')();
    return this.store.get<Jukebox>('Jukebox')?.isSounding ?? false;
  });

  /** Whether the room brings its sounds to the loudness of their kind. */
  private readonly levels = computed(() => {
    this.objectChange.versionOf('Config')();
    return roomMix().autoLevel;
  });

  /** The piece of the adventure's music this seat plays now, and the level it plays it at; null for none. */
  readonly tune = computed(
    (): DeckTune | null => {
      const run = this.run();
      if (!run || this.isJukeboxSounding()) return null;
      const tune = runTuneOf(run);
      return tune && { url: tune.url, holds: tune.holds, level: runTuneLevel(tune, this.levels()) };
    },
    { equal: (a, b) => a?.url === b?.url && a?.level === b?.level }
  );

  constructor() {
    effect(() => {
      const tune = this.tune();
      untracked(() => this.deck.play(tune));
    });
    const release = onFirstUserInteraction(() => {
      this.deck.retry();
      return false;
    });
    inject(DestroyRef).onDestroy(() => {
      release();
      this.deck.dispose();
    });
  }
}
