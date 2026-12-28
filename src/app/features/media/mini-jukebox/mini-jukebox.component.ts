import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { keepInRange, WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { WIDGET_MINI_PLAYER } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { observeSize } from '@axe/core/util/observe-size';
import { AudioProfile } from '@axe/domain/media/audio-profile';
import { AudioTag } from '@axe/domain/media/audio-tag';
import { Jukebox } from '@axe/domain/media/jukebox';
import { BackgroundSoundPlaybackService } from '@axe/features/media/background-sound-playback.service';
import { JukeboxPlaybackService } from '@axe/features/media/jukebox-playback.service';
import { JukeboxSeekBar } from '@axe/features/media/jukebox-seek-bar';
import { DjDeckComponent } from '@axe/features/media/mini-jukebox/dj-deck/dj-deck.component';
import { readDeckOpen, writeDeckOpen } from '@axe/features/media/mini-jukebox/dj-deck-preference';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { TableBoundDirective } from '@axe/ui/directives/table-bound.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { type DockToolHead, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * How far down the table's part of the screen the player stands until it is dragged: under the badge
 * of the recording at the top right of the table, which it would cover there.
 */
export const MINI_PLAYER_TOP_PX = 40;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'mini-jukebox',
  templateUrl: './mini-jukebox.component.html',
  providers: [JukeboxSeekBar],
  imports: [
    KeyPressDirective,
    ReloadNoticeDirective,
    TextTooltipDirective,
    FormsModule,
    DraggableDirective,
    TableBoundDirective,
    ToolDockDirective,
    TranslocoModule,
    DjDeckComponent,
    UiEmptyStateComponent,
    UiEmptyActionComponent,
  ],
})
export class MiniJukeboxComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly audioStorage = inject(AudioStorage);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dock = inject(PanelDockService);
  private readonly layout = inject(WidgetLayoutService);
  protected readonly widgets = inject(WidgetVisibilityService);
  private readonly toolDock = viewChild.required(ToolDockDirective);
  private readonly brief = viewChild<TemplateRef<unknown>>('brief');
  /**
   * The head the player is drawn with docked, which folds it in place of its own button shrinking it
   * to an icon, says in a row what plays with the button for it and the volume, and hides it as the widget
   * menu does.
   */
  protected readonly dockHead: DockToolHead = {
    icon: 'play_circle',
    label: 'app.fab.miniPlayer',
    hide: () => this.widgets.miniPlayer.set(false),
    brief: () => this.brief(),
  };
  protected readonly briefButtonClass =
    'touch-target hover:bg-ui-hover text-ui-muted hover:text-ui-text m-0 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent p-0 hover:shadow-none disabled:cursor-not-allowed disabled:opacity-30 [&_.material-icons]:text-[18px]!';
  protected readonly playback = inject(JukeboxPlaybackService);
  protected readonly backgroundSounds = inject(BackgroundSoundPlaybackService);
  private readonly personalVolumes = inject(PersonalVolumeService);
  private readonly roomPanels = inject(RoomPanelService);

  readonly isPlaylistOpen = signal(false);
  readonly isMinimized = signal(false);
  /** Whether the DJ deck is open under the player, remembered in this browser. */
  readonly isDeckOpen = signal(readDeckOpen());
  /**
   * Whether the track's name is too long for its box and so slides along it. Measured when the
   * name or the width of its box changes, not on every draw of the player.
   */
  readonly isTitleScrolling = signal(false);
  private readonly titleBoxWidth = signal(0);
  readonly isSeekLocked = this.playback.isSeekLocked;
  /** The seek bar over the room's track, with the drag on it that is this player's own. */
  protected readonly seekBar = inject(JukeboxSeekBar);
  readonly playerEl = viewChild.required<ElementRef<HTMLElement>>('playerEl');
  readonly titleTextEl = viewChild<ElementRef<HTMLElement>>('titleTextEl');

  /** The sound the jukebox last played, kept while it is stopped so it can be played again. */
  readonly lastAudioIdentifier = linkedSignal<string, string>({
    source: () => {
      this.objectChange.versionOf('Jukebox')();
      return this.jukebox?.audioIdentifier ?? '';
    },
    computation: (playing, previous) => playing || previous?.value || '',
  });

  private initialLeft = '';
  private initialTop = '';
  private expandedWidth = 0;
  private expandedHeight = 0;

  constructor() {
    afterNextRender(() => {
      const el = this.playerEl().nativeElement;
      const range = this.dock.tableRange();
      const kept = this.layout.spotOf(WIDGET_MINI_PLAYER);
      const spot = kept
        ? this.layout.keepInView(kept, el.offsetWidth, el.offsetHeight)
        : { left: range.right - el.offsetWidth - 37, top: range.top + MINI_PLAYER_TOP_PX };
      el.style.left = `${spot.left}px`;
      el.style.top = `${spot.top}px`;
      this.initialLeft = el.style.left;
      this.initialTop = el.style.top;
      this.expandedWidth = el.offsetWidth;
      this.expandedHeight = el.offsetHeight;
    });
    effect(() => {
      if (this.toolDock().side() !== null) this.isMinimized.set(false);
    });
    effect((onCleanup) => {
      const box = this.titleTextEl()?.nativeElement.parentElement;
      if (!box) return;
      onCleanup(observeSize(box, (size) => this.titleBoxWidth.set(size.width)));
    });
    afterRenderEffect({
      earlyRead: () => {
        this.trackName();
        this.titleBoxWidth();
        const textEl = this.titleTextEl()?.nativeElement;
        const box = textEl?.parentElement;
        return textEl && box ? textEl.scrollWidth - box.clientWidth : 0;
      },
      write: (overflow) => {
        const textEl = this.titleTextEl()?.nativeElement;
        const scrolls = !!textEl && overflow() > 2;
        if (scrolls) textEl.style.setProperty('--scroll-dist', `-${overflow()}px`);
        else textEl?.style.removeProperty('--scroll-dist');
        this.isTitleScrolling.set(scrolls);
      },
    });
  }

  private get jukebox(): Jukebox | null {
    return this.objectStore.get<Jukebox>('Jukebox') ?? null;
  }

  readonly isPlaying = this.playback.isPlaying;
  readonly isPaused = this.playback.isPaused;
  /** Whether the room hears music, a jingle over its held track included, which the disc shows by turning. */
  readonly isSounding = this.playback.isSounding;
  readonly isShuffled = this.playback.isShuffled;
  readonly activePlaylist = this.playback.activePlaylist;
  readonly hasManyPlaylists = computed(() => this.playback.playlists().length > 1);

  readonly trackName = computed(() => {
    this.objectChange.versionOf('Jukebox')();
    return this.jukebox?.audio?.name ?? null;
  });

  readonly trackTag = computed(() => {
    this.objectChange.versionOf('Jukebox')();
    const id = this.jukebox?.audioIdentifier;
    if (!id) return '';
    return AudioTag.get(id)?.tag ?? 'BGM';
  });

  readonly lastTrackName = computed(() => {
    const id = this.lastAudioIdentifier();
    return this.audioStorage.get(id)?.name ?? null;
  });

  readonly lastTrackTag = computed(() => {
    const id = this.lastAudioIdentifier();
    if (!id) return '';
    return AudioTag.get(id)?.tag ?? 'BGM';
  });

  readonly repeatMode = this.playback.repeatMode;
  /** Whether this player may change what the room plays, which a guest may not. */
  readonly canOperate = this.playback.canOperate;
  /** Whether this player may turn shuffle and repeat, which only the game master may. */
  readonly canChangeModes = this.playback.canChangeModes;

  /** The names of the background sounds playing, one after another, for the line under the controls. */
  readonly backgroundNames = computed(() =>
    this.backgroundSounds
      .playing()
      .map((sound) => sound.name)
      .filter((name) => name.length > 0)
      .join(' · ')
  );

  readonly artworkUrl = computed(() => {
    this.playback.clock();
    this.objectChange.versionOf('Jukebox')();
    return this.jukebox?.audio?.artworkUrl ?? null;
  });

  /** The position and length of the room's track, or a dash while no track is held. */
  readonly timeDisplay = computed(() => this.seekBar.time() ?? '—');

  /** Where the places marked in the room's track lie along the seek bar, as percentages of its length. */
  readonly cueMarks = computed<{ slot: number; percent: number }[]>(() => {
    this.playback.clock();
    this.objectChange.versionOf('Jukebox')();
    const identifier = this.jukebox?.audioIdentifier ?? '';
    if (!identifier) return [];
    this.objectChange.versionOf(`audiotag_${identifier}`)();
    const duration = this.playback.duration();
    if (!(duration > 0) || !Number.isFinite(duration)) return [];
    return AudioProfile.cuesOf(identifier).flatMap((at, slot) =>
      at === null ? [] : [{ slot, percent: Math.min(100, (at / duration) * 100) }]
    );
  });

  /** The tracks the room plays through, as listed. */
  readonly bgmList = this.playback.queue;

  /**
   * Whether the room has no track at all: nothing to play through, every playlist empty, and nothing
   * held or sounding. The player then offers only adding tracks and its volume, in place of controls
   * that could do nothing; a track merely stopped keeps them, as play still starts it.
   */
  readonly hasNoTracks = computed(
    () =>
      !this.bgmList().length &&
      this.playback.playlists().every((playlist) => playlist.count === 0) &&
      !this.isPlaying() &&
      !this.isPaused() &&
      !this.playback.jingle()
  );

  /**
   * Plays the track before the current one for the whole room, going round to the last, or starts
   * the current one again when it is a few seconds in.
   */
  playPrev() {
    this.playback.previous();
  }

  /** Plays the track after the current one for the whole room, going round to the first. */
  playNext() {
    this.playback.next();
  }

  /** Pauses the room's music, goes on with it from where it was paused, or starts the playlist when nothing is held. */
  togglePlayPause() {
    this.playback.togglePlayPause();
  }

  /** Steps the room's repeat mode on through none, the whole playlist and one track. */
  cycleRepeatMode() {
    this.playback.cycleRepeatMode();
  }

  /** Turns shuffle on or off for the whole room. */
  toggleShuffle() {
    this.playback.toggleShuffle();
  }

  /** Moves the room on to the next or previous playlist and starts it. */
  stepPlaylist(direction: 1 | -1) {
    this.playback.stepPlaylist(direction);
  }

  /** Brings up the jukebox, where tracks are added to the room. */
  openJukebox() {
    this.roomPanels.show('jukebox');
  }

  /** Opens or closes the track list under the player. */
  togglePlaylist() {
    this.isPlaylistOpen.update((v) => !v);
  }

  /** Opens or closes the DJ deck under the player, and remembers which in this browser. */
  toggleDeck() {
    const open = !this.isDeckOpen();
    this.isDeckOpen.set(open);
    writeDeckOpen(open);
  }

  /**
   * Shrinks the player to an icon near the bottom-right corner of the table's part of the screen,
   * or brings it back to where it first stood, kept inside that part. A player docked at an edge of
   * the screen is folded by the head it is drawn with there instead, and stays as it is.
   */
  toggleMinimize() {
    if (this.toolDock().docking()) return;
    const willMinimize = !this.isMinimized();
    this.isMinimized.set(willMinimize);
    const el = this.playerEl().nativeElement;
    const range = this.dock.tableRange();
    if (willMinimize) {
      el.style.left = `${range.right - 64}px`;
      el.style.top = `${range.bottom - 64}px`;
    } else {
      const margin = 3;
      const kept = keepInRange(
        { left: parseFloat(this.initialLeft) || 0, top: parseFloat(this.initialTop) || 0 },
        this.expandedWidth,
        this.expandedHeight,
        range,
        margin
      );
      el.style.left = `${kept.left}px`;
      el.style.top = `${kept.top}px`;
    }
  }

  /** Plays the track the user clicked in the list for the whole room. */
  playFromList(audio: AudioFile) {
    this.playback.play(audio);
  }

  /**
   * The music volume from the player's slider, the same one the jukebox panel sets.
   *
   * Setting it changes what this browser plays at, scaled by the room volume, and is remembered in
   * this browser; it is not sent to other peers.
   */
  get volume(): number {
    return this.personalVolumes.get('bgm');
  }
  set volume(v: number) {
    this.personalVolumes.set('bgm', v);
  }
}
