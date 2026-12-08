import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { YouTubePlayer } from '@angular/youtube-player';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { DEFAULT_PERSONAL_VOLUMES } from '@axe/application/media/personal-volumes';
import { ShownPictureUrls } from '@axe/application/media/shown-picture-urls';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { VolumeType } from '@axe/core/storage/audio-output';
import { AudioPlayer } from '@axe/core/storage/audio-player';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { observeSize } from '@axe/core/util/observe-size';
import { CutIn, cutInPanelBox } from '@axe/domain/media/cut-in';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { CUT_IN_MODEL_STANDS, cutInModelDoing } from '@axe/domain/media/cut-in-model';
import { cutInPlaybackMs } from '@axe/domain/media/cut-in-playback-window';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import type { CutInSpeaker } from '@axe/domain/media/cut-in-speaker';
import type { CutInClockSpan } from '@axe/domain/media/cut-in-words';
import { mixLevelOf } from '@axe/domain/media/mix-level';
import { Config } from '@axe/domain/peer/config';
import { type CutInSoundHandle, CutInSoundService } from '@axe/features/media/cut-in-sound.service';
import { CutInStageComponent } from '@axe/features/media/cut-in-stage/cut-in-stage.component';
import { ModelPreviewComponent } from '@axe/ui/components/piece-model-fields/model-preview.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';

interface CutInVideoTarget {
  setVolume: (volume: number) => void;
  playVideo: () => void;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
}

/**
 * When the video of a cut-in began to play, shared between the windows opened for one cut-in: the
 * first of them to play starts it, and the rest join that far into the video.
 */
export interface CutInVideoClock {
  startedAtMs: number | null;
}

/**
 * How long a video cut-in waits for its video to begin playing, on top of its play time, before it
 * closes all the same, as one that never plays would stay open for good.
 */
export const CUT_IN_VIDEO_START_LIMIT_MS = 30_000;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cut-in-window',
  templateUrl: './cut-in-window.component.html',
  imports: [YouTubePlayer, SafePipe, CutInStageComponent, ModelPreviewComponent],
  providers: [ShownPictureUrls],
})
export class CutInWindowComponent {
  private readonly panelService = inject(PanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly audioStorage = inject(AudioStorage);
  private readonly imageStorage = inject(ImageStorage);
  private readonly shownUrls = inject(ShownPictureUrls);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly cutInSound = inject(CutInSoundService);
  private readonly personalVolumes = inject(PersonalVolumeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly cutInArea = viewChild<ElementRef<HTMLDivElement>>('cutInArea');
  /**
   * The size of the cut-in area, kept as it changes. Reading it off the element instead makes the
   * browser lay the whole page out again on every check of the window, which is every change to
   * the room while a cut-in is showing.
   */
  private readonly areaSize = signal({ width: 640, height: 340 });
  readonly videoPlayer = viewChild<YouTubePlayer>('videoPlayerComponent');

  left = 0;
  top = 0;
  width = 200;
  height = 150;

  readonly audioPlayer: AudioPlayer = new AudioPlayer();
  /** This window's own scene sounds, so closing it says nothing about anyone else's. */
  private sceneSound: CutInSoundHandle | null = null;
  private cutInTimeOut: ReturnType<typeof setTimeout> | null = null;
  private resolveFirstRender: (() => void) | null = null;
  private readonly firstRender = new Promise<void>((resolve) => {
    this.resolveFirstRender = resolve;
  });
  private readyVideoTarget: CutInVideoTarget | null = null;
  private isVideoCued = false;
  private isVideoStarted = false;
  private destroyed = false;

  private _videoId = '';
  private readonly _videoIdSig = signal('');

  readonly isVisible = computed(() => {
    if (this.panelService.invisible) return '';
    return this._videoIdSig() !== '' ? 'visible' : 'hidden';
  });

  forceNoLoop = false;
  private readonly audioEnabledState = signal(true);

  /**
   * Whether this window plays the cut-in's sound.
   *
   * A cut-in repeated towards several sides of the screen opens a window for each, and only the
   * main one has sound, so it is heard once. A window without sound also mutes its video.
   */
  get audioEnabled(): boolean {
    return this.audioEnabledState();
  }
  set audioEnabled(value: boolean) {
    this.audioEnabledState.set(value);
  }

  panelLayout: { left: number; top: number; width: number; height: number } | null = null;
  playbackStartedAtMs: number | null = null;
  playbackOffsetMs = 0;
  /** When this cut-in's video began to play, shared with the other windows of the cut-in. */
  private videoClock: CutInVideoClock = { startedAtMs: null };
  /** How long the window stays open once its video plays, 0 for as long as the video runs. */
  private videoPlaybackMs = 0;
  private isVideoPlaying = false;
  protected readonly playbackStarted = signal(false);
  /**
   * When the cut-in came up here and how long it stays, which the words of its layers telling the time
   * read: from the start this window's playback joined, for as long as it plays before closing of itself.
   * A video's time to stay counts from when the video began to play, as its closing does.
   */
  protected readonly clockSpan = signal<CutInClockSpan | null>(null);

  cutIn: CutIn | null = null;
  /** Who the cut-in is played for: whose portrait and name its layers show, where they ask. */
  speaker: CutInSpeaker | null = null;
  playListId = '';

  /** The layers this cut-in is built from, if it is built from any. */
  readonly scene = computed<CutInScene | null>(() => {
    if (!this.cutIn) return null;
    this.objectChange.collectionOf(CutInScene.aliasName)();
    this.objectChange.collectionOf(CutInLayer.aliasName)();
    const scene = this.cutIn.scene;
    return scene && scene.layers.length > 0 ? scene : null;
  });

  /** Whether the cut-in shows a 3D model, which a video cut-in does not. */
  protected readonly modelShown = computed(() => {
    this.playbackStarted();
    const cutIn = this.cutIn;
    if (!cutIn) return false;
    this.objectChange.versionOf(cutIn.identifier)();
    return `${cutIn.modelIdentifier ?? ''}`.trim() !== '' && !cutIn.videoId;
  });

  /** What the cut-in's model does from the moment the cut-in is shown: walk, act once, or only stand. */
  protected readonly modelDoing = computed(() => {
    const cutIn = this.cutIn;
    if (!this.playbackStarted() || !cutIn) return CUT_IN_MODEL_STANDS;
    this.objectChange.versionOf(cutIn.identifier)();
    return cutInModelDoing(`${cutIn.modelAct ?? ''}`, cutIn.identifier, this.modelShownAtMs());
  });
  /**
   * When the cut-in began to be shown, on the clock frames are timed by, which its model's act is
   * timed on: for a window joining a shared start, as far back as its sounds join it, so that the
   * model is as far into its act as on every other window.
   */
  private readonly modelShownAtMs = signal(0);

  readonly cutInImageUrl = computed(() => {
    this.objectChange.fileVersion();
    if (!this.cutIn) return ImageFile.Empty.url;
    this.objectChange.versionOf(this.cutIn.identifier)();
    if (this.cutIn.videoId) return '';
    const file = this.imageStorage.get(this.cutIn.imageIdentifier);
    return file ? this.shownUrls.urlOf(file) : ImageFile.Empty.url;
  });

  /**
   * The volume the video plays at, from 0 to 100: the cut-in's own, scaled by the listener's cut-in
   * volume and the room's volumes for cut-ins, and 0 while this window's sound is off.
   *
   * The video plays in a frame of its own that the audio channels never reach, so the volumes are
   * applied here instead. The listener's volume counts from the half it starts at, so a listener who
   * has not touched it hears the video as the cut-in sets it.
   */
  readonly videoVolumeSig = computed(() => {
    if (this.cutIn) this.objectChange.versionOf(this.cutIn.identifier)();
    this.objectChange.versionOf('Config')();
    if (!this.audioEnabledState()) return 0;
    const roomScale = this.objectStore.get<Config>('Config')?.roomScaleFor(VolumeType.CUT_IN) ?? 1;
    const scale = (this.personalVolumes.levelOf('cutIn') / DEFAULT_PERSONAL_VOLUMES.cutIn) * roomScale;
    return Math.min(100, Math.round((this.cutIn?.videoVolume ?? 50) * scale));
  });

  constructor() {
    this.objectChange.startCutIn$.subscribe((event) => {
      const cutIn = event.cutIn as CutIn;
      if (this.cutIn) {
        if (this.cutIn.identifier === cutIn.identifier || this.cutIn.tagName === cutIn.tagName) {
          this.panelService.close();
        }
      }
    }, this.destroyRef);
    this.objectChange.soundOnlyCutIn$.subscribe((event) => {
      const cutIn = event.cutIn as CutIn;
      if (this.cutIn && cutIn?.videoId) {
        if (this.cutIn.identifier === cutIn.identifier || this.cutIn.tagName === cutIn.tagName) {
          this.panelService.close();
        }
      }
    }, this.destroyRef);
    this.objectChange.stopCutInByBgm$.subscribe(() => {
      if (this.cutIn) {
        const audio = this.audioStorage.get(this.cutIn.audioIdentifier);
        if (this.cutIn.tagName === '' && audio) {
          this.panelService.close();
        }
      }
    }, this.destroyRef);
    this.objectChange.stopCutIn$.subscribe((event) => {
      const cutIn = event.cutIn as CutIn;
      if (this.cutIn) {
        if (this.cutIn.identifier === cutIn.identifier) {
          this.panelService.close();
        }
      }
    }, this.destroyRef);
    afterNextRender(() => {
      this.resolveFirstRender?.();
      this.resolveFirstRender = null;
      if (this.cutIn) this.moveCutInPos();
    });
    effect(() => {
      const vol = this.videoVolumeSig();
      this.videoPlayer()?.setVolume(vol);
    });
    effect((onCleanup) => {
      const area = this.cutInArea()?.nativeElement;
      if (!area) return;
      onCleanup(observeSize(area, (size) => this.areaSize.set(size)));
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.resolveFirstRender?.();
      this.resolveFirstRender = null;
      this.readyVideoTarget = null;
      if (this.cutInTimeOut) {
        clearTimeout(this.cutInTimeOut);
        this.cutInTimeOut = null;
      }
      this.stopCutIn();
    });
  }

  /**
   * Waits for this face to have a DOM and for its ordinary images to be decoded.
   * YouTube readiness is deliberately not part of this barrier; it joins the shared
   * clock when its iframe says it is ready.
   */
  async prepareCutIn(): Promise<void> {
    await this.firstRender;
    if (this.destroyed) return;

    const images = Array.from(this.cutInArea()?.nativeElement.querySelectorAll('img') ?? []);
    await Promise.allSettled(
      images.map((image) => (typeof image.decode === 'function' ? image.decode() : Promise.resolve()))
    );
  }

  /**
   * Starts the cut-in's picture or video and its sounds, and closes the window when its playback
   * time runs out.
   *
   * Given the moment a shared start was taken, playback joins that far in, so the windows opened
   * for one cut-in stay together; the scene sounds can be given an offset of their own. A video's
   * play time counts from when the video begins to play rather than from here, as loading it may
   * take longer than it plays: the windows of one cut-in share when that was through `videoClock`.
   * Does nothing without a cut-in or once the window is gone.
   */
  startCutIn(startedAtMs?: number, sceneSoundOffsetMs?: number, videoClock?: CutInVideoClock) {
    if (!this.cutIn || this.destroyed) return;
    this.playbackStartedAtMs = startedAtMs ?? null;
    this.playbackOffsetMs = startedAtMs === undefined ? 0 : Math.max(0, Date.now() - startedAtMs);
    if (videoClock) this.videoClock = videoClock;

    if (this.cutIn.videoId) {
      this._videoId = this.cutIn.videoId;
      this._videoIdSig.set(this._videoId);
    }

    const audio = this.cutIn.audio;
    if (audio && this.audioEnabled) {
      this.audioPlayer.volumeType = VolumeType.CUT_IN;
      this.audioPlayer.loop = this.cutIn.isLoop;
      this.audioPlayer.trim = mixLevelOf(audio.identifier, 'music');
      if (!this.cutIn.videoId) {
        this.audioPlayer.play(audio);
        if (this.playbackOffsetMs > 0) this.audioPlayer.seekTo(this.playbackOffsetMs / 1000);
      }
    }

    const scene = this.cutIn.scene;
    if (scene && scene.layers.length > 0 && this.audioEnabled) {
      this.sceneSound = this.cutInSound.play(scene, sceneSoundOffsetMs ?? this.playbackOffsetMs, scene.sceneLoop);
    }

    const playbackMs = cutInPlaybackMs(this.cutIn, this.cutIn.scene);
    const shownAtMs = Date.now() - this.playbackOffsetMs;
    this.clockSpan.set({
      shownAtMs,
      playbackMs,
      countsFromMs: this.cutIn.videoId ? this.videoClock.startedAtMs : shownAtMs,
    });

    this.modelShownAtMs.set(performance.now() - this.playbackOffsetMs);
    this.playbackStarted.set(true);
    if (this.readyVideoTarget && this.isVideoCued) this.startVideo(this.readyVideoTarget);

    if (this.cutIn.videoId) {
      this.videoPlaybackMs = playbackMs;
      if (playbackMs > 0 && !this.isVideoPlaying) this.closeIn(CUT_IN_VIDEO_START_LIMIT_MS + playbackMs);
    } else if (playbackMs > 0) {
      this.closeIn(playbackMs - this.playbackOffsetMs);
    }
  }

  /** Closes the window once a time has passed, in place of any close already waiting. */
  private closeIn(ms: number): void {
    if (this.cutInTimeOut) clearTimeout(this.cutInTimeOut);
    this.cutInTimeOut = setTimeout(
      () => {
        this.cutInTimeOut = null;
        this.panelService.close();
      },
      Math.max(0, ms)
    );
  }

  /**
   * Starts counting the play time from the video beginning to play, or from when the first window of
   * the cut-in's did, the first time it plays.
   */
  private countFromPlaying(): void {
    if (this.isVideoPlaying) return;
    this.isVideoPlaying = true;
    const now = Date.now();
    this.videoClock.startedAtMs ??= now;
    const countsFromMs = this.videoClock.startedAtMs;
    this.clockSpan.update((span) => span && { ...span, countsFromMs });
    if (this.videoPlaybackMs > 0) this.closeIn(this.videoPlaybackMs - (now - this.videoClock.startedAtMs));
  }

  /** Stops this window's sound and scene sounds. */
  stopCutIn() {
    this.audioPlayer.stop();
    this.sceneSound?.stop();
    this.sceneSound = null;
  }

  /**
   * Sizes and places the panel: to the layout handed in when there is one, and otherwise to the
   * cut-in's own size at its position within the browser window.
   */
  moveCutInPos() {
    if (this.panelLayout) {
      this.width = this.panelLayout.width;
      this.height = this.panelLayout.height;
      this.left = this.panelLayout.left;
      this.top = this.panelLayout.top;
    } else if (this.cutIn) {
      const box = cutInPanelBox(this.cutIn, { width: window.innerWidth, height: window.innerHeight });
      this.width = box.width;
      this.height = box.height;
      this.left = box.left;
      this.top = box.top;
    }
    this.panelService.width = this.width;
    this.panelService.height = this.height;
    this.panelService.left = this.left;
    this.panelService.top = this.top;
  }

  /** The YouTube video the cut-in plays, or empty when it plays none. */
  get videoId(): string {
    if (!this.cutIn) return '';
    if (this._videoId === '') this._videoId = this.cutIn.videoId;
    return this._videoId;
  }

  /** The volume the video plays at, which is 0 while this window's sound is off. */
  get videoVolume(): number {
    return this.videoVolumeSig();
  }

  /**
   * The width given to the YouTube player, following the cut-in area, or 640 before the area
   * has been measured.
   */
  get youTubeWidth(): number {
    return this.areaSize().width;
  }

  /**
   * The height given to the YouTube player, following the cut-in area, or 340 before the area
   * has been measured.
   */
  get youTubeHeight(): number {
    return this.areaSize().height;
  }

  /** Where in the video it is cued: the cut-in's start time, from which it begins to play. */
  get videoStartSeconds(): number {
    return +(this.cutIn?.videoStart ?? 0);
  }

  /**
   * Takes hold of the YouTube player once it is ready and sets its volume.
   *
   * The video is not started here: the player component cues the video once it has told its
   * listeners it is ready, and a video started before the cue has finished stays at its first
   * frame. It starts when the player says the video is cued, or when playback begins after that.
   */
  onPlayerReady($event: { target: CutInVideoTarget }) {
    this.readyVideoTarget = $event.target;
    $event.target.setVolume(this.videoVolume);
  }

  private startVideo(target: CutInVideoTarget): void {
    if (this.isVideoStarted) return;
    this.isVideoStarted = true;
    target.setVolume(this.videoVolume);
    // Another window of the cut-in already playing its video is joined that far in.
    const startedAtMs = this.videoClock.startedAtMs;
    if (startedAtMs !== null && target.seekTo) {
      const elapsedSeconds = Math.max(0, Date.now() - startedAtMs) / 1000;
      target.seekTo(+(this.cutIn?.videoStart ?? 0) + elapsedSeconds, true);
    }
    target.playVideo();
  }

  /**
   * Follows the YouTube player's state.
   *
   * Once the video is cued it starts, if playback has begun, and the play time counts from when it
   * first plays. When the video ends, a looping cut-in plays again from its start time unless looping
   * is forced off, and otherwise the window closes.
   */
  onPlayerStateChange($event: {
    data: number;
    target?: { seekTo?: (seconds: number, allowSeekAhead: boolean) => void; playVideo?: () => void };
  }) {
    const state = $event.data;
    if (state === 1) {
      if (this.playbackStarted()) this.countFromPlaying();
    }
    if (state === 5) {
      this.isVideoCued = true;
      if (this.playbackStarted() && this.readyVideoTarget) this.startVideo(this.readyVideoTarget);
    }
    if (state === 0) {
      if (!this.forceNoLoop && this.cutIn?.isLoop && $event.target?.seekTo && $event.target?.playVideo) {
        const startSec = this.cutIn.videoStart ? +this.cutIn.videoStart : 0;
        $event.target.seekTo(startSec, true);
        $event.target.playVideo();
      } else {
        this.cutInTimeOut = null;
        this.panelService.close();
      }
    }
  }
}
