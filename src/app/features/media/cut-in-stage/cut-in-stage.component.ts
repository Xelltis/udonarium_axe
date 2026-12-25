import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ShownPictureUrls } from '@axe/application/media/shown-picture-urls';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { chatFontWanted$ } from '@axe/core/event/domain-events';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { clamp } from '@axe/core/util/clamp';
import { observeSize } from '@axe/core/util/observe-size';
import { chatFontsNamedIn } from '@axe/domain/chat/chat-decoration';
import { clipCss } from '@axe/domain/media/cut-in-clip';
import { fillCss } from '@axe/domain/media/cut-in-fill';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { scrambleSeedOf } from '@axe/domain/media/cut-in-letter-glyph';
import {
  drawsByLetter,
  letterAtRest,
  letterFilter,
  letterFrames,
  letterMotionOf,
  letterPoseAt,
  type LetterRun,
  lettersOf,
  letterSpecOf,
  letterTransform,
  type PlacedLetter,
} from '@axe/domain/media/cut-in-letter-motion';
import { type CutInPortraitFit, portraitFitTransform } from '@axe/domain/media/cut-in-portrait-fit';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import {
  layerFilter,
  layerOrigin,
  layerTransform,
  layerWindow,
  sampleLayerAt,
  sceneDurationOf,
  toCrumbleFrames,
  toWebAnimationFrames,
  toWipeFrames,
} from '@axe/domain/media/cut-in-scene-timeline';
import { type CutInSpeaker, PORTRAIT_SILHOUETTE_URL } from '@axe/domain/media/cut-in-speaker';
import { wipeCss } from '@axe/domain/media/cut-in-wipe';
import {
  cutInClockAt,
  type CutInClockReading,
  type CutInClockSpan,
  fillCutInWords,
  hasCutInClockWord,
} from '@axe/domain/media/cut-in-words';
import { type StageFit, stageFit } from '@axe/features/media/cut-in-editor/cut-in-stage-geometry';
import { LetterScrambler } from '@axe/features/media/cut-in-stage/letter-scrambler';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';

/** How many keyframes all the letters of one layer may have between them, before each gets fewer. */
const LETTER_FRAME_BUDGET = 6000;

/** How often words telling the time are written again, in ms. */
const CLOCK_TICK_MS = 1000;

/**
 * The layers of a cut-in, drawn and set going.
 *
 * The playing window and the editor's preview show the same thing, so this draws for
 * both: playing runs the animations, and holding still puts every one of them at the
 * same moment on the clock.
 *
 * The moving is handed to the browser through the Web Animations API rather than
 * driven a frame at a time. Transforms and opacity then run off the main thread, which
 * is busy decoding pictures and starting sound at exactly the moment a cut-in appears,
 * and nothing here has to wake change detection sixty times a second.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'cut-in-stage',
  templateUrl: './cut-in-stage.component.html',
  host: { class: 'own-word-size block' },
  imports: [SafePipe],
})
export class CutInStageComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly shownUrls = inject(ShownPictureUrls, { optional: true });
  private readonly motion = inject(MotionService);
  private readonly elementRef = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly t = inject(TRANSLATE_FN);

  readonly scene = input<CutInScene | null>(null);
  /** The coordinates the layers were laid out in, which are the cut-in's own. */
  readonly sceneWidth = input(0);
  readonly sceneHeight = input(0);
  readonly playing = input(true);
  /** Where a shared playback clock already stood when this copy was mounted. */
  readonly startOffsetMs = input(0);
  /** Where the scrubber stands, in ms. Read only while it is not playing. */
  readonly playheadMs = input(0);
  /** How far the stage is leaned into, past the scale that fits the scene in. */
  readonly zoom = input(1);
  /** Who the cut-in is played for: whose portrait and name its layers show where they ask. */
  readonly speaker = input<CutInSpeaker | null>(null);
  /**
   * When the cut-in came up on this screen and how long it stays, which its words telling the time
   * read; null for a preview, whose words read the playhead as how long it has been up.
   */
  readonly clockSpan = input<CutInClockSpan | null>(null);
  /** In a preview, how long the cut-in stays up once played, 0 for until something takes it away. */
  readonly previewPlaybackMs = input(0);

  private readonly layerElements = viewChildren<ElementRef<HTMLElement>>('layerElement');
  private readonly wipeElements = viewChildren<ElementRef<HTMLElement>>('wipeElement');
  private readonly crumbleElements = viewChildren<ElementRef<HTMLElement>>('crumbleElement');
  private readonly letterElements = viewChildren<ElementRef<HTMLElement>>('letterElement');
  private readonly handles = new Map<string, Animation>();
  private readonly wipeHandles = new Map<string, Animation>();
  private readonly crumbleHandles = new Map<string, Animation>();
  private readonly letterHandles = new Map<string, Animation[]>();
  /** The letter elements each moving text layer's letters were set going on, in their order. */
  private readonly letterTargets = new Map<string, readonly Element[]>();
  /** How the animations were last set going, which letters set going later follow. */
  private builtOptions: KeyframeAnimationOptions | null = null;
  /** The letters each moving text layer was last drawn with, kept while its words stay the same. */
  private readonly letterLines = new Map<string, { text: string; lines: PlacedLetter[][] }>();
  /** Writes the glyphs decoding letters show over their own. */
  private readonly scrambler = new LetterScrambler();
  private readonly hostSize = signal({ width: 0, height: 0 });
  /** The moment words telling the time were last written for, moved on a second at a time while any are shown. */
  private readonly clockNow = signal(Date.now());

  readonly layers = computed<CutInLayer[]>(() => {
    const scene = this.scene();
    if (!scene) return [];
    this.objectChange.versionOf(scene.identifier)();
    this.objectChange.collectionOf(CutInLayer.aliasName)();
    return scene.layers.filter((layer) => !layer.hidden);
  });

  readonly durationMs = computed(() => {
    const scene = this.scene();
    if (!scene) return 0;
    this.objectChange.versionOf(scene.identifier)();
    return sceneDurationOf(scene);
  });

  readonly loops = computed(() => {
    const scene = this.scene();
    if (!scene) return false;
    this.objectChange.versionOf(scene.identifier)();
    return scene.sceneLoop;
  });

  readonly background = computed(() => {
    const scene = this.scene();
    if (!scene) return null;
    this.objectChange.versionOf(scene.identifier)();
    return scene.backgroundColor.length > 0 ? scene.backgroundColor : null;
  });

  /**
   * Where the scene sits inside whatever room it is given.
   *
   * The editor draws its handles over this component from the same measurement and the
   * same helper, so the outline lands exactly on the layer it belongs to.
   */
  readonly fit = computed<StageFit>(() =>
    stageFit({ width: this.sceneWidth(), height: this.sceneHeight() }, this.hostSize(), this.zoom())
  );

  readonly sceneTransform = computed(() => {
    const fit = this.fit();
    return `translate(${fit.offsetX}px, ${fit.offsetY}px) scale(${fit.scale})`;
  });

  /** Whether a layer shown writes a word telling the time, which alone sets the clock going. */
  private readonly tellsTime = computed(() =>
    this.layers().some((layer) => {
      this.objectChange.versionOf(layer.identifier)();
      return layer.kind === 'text' && hasCutInClockWord(layer.text);
    })
  );

  /** What the words telling the time read now: on this screen's showing, or at the playhead of a preview. */
  private readonly clockReading = computed<CutInClockReading>(() => {
    const nowMs = this.clockNow();
    const span = this.clockSpan();
    if (span) return cutInClockAt(nowMs, span);
    const shownAtMs = nowMs - this.playheadMs();
    return cutInClockAt(nowMs, { shownAtMs, playbackMs: this.previewPlaybackMs(), countsFromMs: shownAtMs });
  });

  constructor() {
    this.watchHostSize();
    effect(() => {
      for (const layer of this.layers()) {
        if (layer.kind !== 'text') continue;
        for (const font of chatFontsNamedIn(layer.fontFamily)) chatFontWanted$.emit(font);
      }
    });

    // Building is kept apart from running, so moving the scrubber only moves the clock
    // rather than tearing every animation down and putting it up again sixty times a second.
    afterRenderEffect(() => {
      const layers = this.layers();
      const elements = this.layerElements();
      const durationMs = this.durationMs();
      const loops = this.loops();
      const startOffsetMs = this.startOffsetMs();

      this.build(layers, elements, this.wipeElements(), this.crumbleElements(), durationMs, loops, startOffsetMs);
      this.runTo(untracked(this.playing), untracked(this.playheadMs), layers, elements, durationMs, startOffsetMs);
    });

    afterRenderEffect(() => {
      this.runTo(
        this.playing(),
        this.playheadMs(),
        untracked(this.layers),
        untracked(this.layerElements),
        untracked(this.durationMs),
        this.startOffsetMs()
      );
    });

    afterRenderEffect(() => {
      this.letterElements();
      untracked(() => {
        this.followChangedLetters();
        this.holdStillLetters();
        this.scrambleLetters(this.playing(), this.playheadMs(), this.layers(), this.layerElements(), this.durationMs());
      });
    });

    this.keepClock();
    this.destroyRef.onDestroy(() => {
      this.scrambler.stop();
      this.clearHandles();
    });
  }

  protected origin(layer: CutInLayer): string {
    return layerOrigin(layer);
  }

  /** Where the words sit along the line, as a flex box says it. */
  protected alignOf(layer: CutInLayer): string {
    if (layer.textAlign === 'left') return 'flex-start';
    return layer.textAlign === 'right' ? 'flex-end' : 'center';
  }

  protected clipOf(layer: CutInLayer): string | null {
    this.objectChange.versionOf(layer.identifier)();
    return clipCss(layer.clip) || null;
  }

  /** What has been let in so far, which the browser then travels along on its own. */
  protected wipeOf(layer: CutInLayer): string | null {
    this.objectChange.versionOf(layer.identifier)();
    if (layer.wipeShape === 'none') return null;
    // Where nothing may animate this is the whole of it; where something does, the
    // animation writes over it.
    return wipeCss(layer.wipeShape, sampleLayerAt(layer, this.playheadMs(), this.durationMs()).wipe) || null;
  }

  /** The same again for what the layer leaves by, which rides on an element of its own. */
  protected crumbleOf(layer: CutInLayer): string | null {
    this.objectChange.versionOf(layer.identifier)();
    if (layer.crumbleShape === 'none') return null;
    return wipeCss(layer.crumbleShape, sampleLayerAt(layer, this.playheadMs(), this.durationMs()).crumble) || null;
  }

  /**
   * The picture a layer shows. A portrait's place shows the speaker's portrait, else the layer's own
   * picture, else a grey head and shoulders.
   */
  protected imageUrl(layer: CutInLayer): string {
    this.objectChange.fileVersion();
    const own = this.urlOf(layer.imageIdentifier);
    if (!layer.portraitSlot) return own;
    const portrait = this.speaker()?.imageIdentifier ?? '';
    return (portrait ? this.urlOf(portrait) : '') || own || PORTRAIT_SILHOUETTE_URL;
  }

  /**
   * Where a picture held here is shown from: from a URL of this showing's own where the stage is part
   * of one, as a cut-in opened (see `ShownPictureUrls`), else from the picture's own.
   */
  private urlOf(identifier: string): string {
    const image = this.imageStorage.get(identifier);
    return this.shownUrls ? this.shownUrls.urlOf(image) : (image?.url ?? '');
  }

  /**
   * How the speaker set the portrait a portrait's place shows, or null where they did not set it or
   * the place shows something else, which leaves the picture to the layer's own framing.
   */
  protected portraitFitOf(layer: CutInLayer): CutInPortraitFit | null {
    this.objectChange.fileVersion();
    const speaker = this.speaker();
    if (!layer.portraitSlot || !speaker?.fit || !speaker.imageIdentifier) return null;
    return this.imageStorage.get(speaker.imageIdentifier)?.url ? speaker.fit : null;
  }

  protected readonly fitTransform = portraitFitTransform;

  /**
   * A text layer's words, with the speaker's name and the clock put in where they ask for them. The
   * clock is read only by words that tell the time, so no other words are written again as it moves.
   */
  protected textOf(layer: CutInLayer): string {
    return fillCutInWords(layer.text, {
      speakerName: this.speaker()?.name,
      unknownSpeaker: this.t('feature.media.cutIn.unknownSpeaker'),
      clock: () => this.clockReading(),
    });
  }

  /**
   * The letters of a text layer drawn a letter at a time, as `drawsByLetter` decides, a line to a
   * list; null for a layer whose words are drawn all at once.
   */
  protected letterLinesOf(layer: CutInLayer): PlacedLetter[][] | null {
    this.objectChange.versionOf(layer.identifier)();
    const text = this.textOf(layer);
    if (!drawsByLetter(letterSpecOf(layer), text)) return null;
    const kept = this.letterLines.get(layer.identifier);
    if (kept?.text === text) return kept.lines;
    const lines = lettersOf(text);
    this.letterLines.set(layer.identifier, { text, lines });
    return lines;
  }

  /**
   * Whether a text layer's letters decode, each holding a glyph over its own letter for
   * `LetterScrambler` to write: the letter keeps its width, so a glyph turning over moves nothing.
   */
  protected scramblesOf(layer: CutInLayer): boolean {
    this.objectChange.versionOf(layer.identifier)();
    return letterMotionOf(layer.letterMotion) === 'decode';
  }

  protected fillOf(layer: CutInLayer): string {
    this.objectChange.versionOf(layer.identifier)();
    return fillCss(layer.fill);
  }

  protected textShadowOf(layer: CutInLayer): string | null {
    if (layer.strokeWidthPx <= 0 || layer.strokeColor.length < 1) return null;
    const width = layer.strokeWidthPx;
    return [
      `${width}px 0 0 ${layer.strokeColor}`,
      `-${width}px 0 0 ${layer.strokeColor}`,
      `0 ${width}px 0 ${layer.strokeColor}`,
      `0 -${width}px 0 ${layer.strokeColor}`,
    ].join(', ');
  }

  private build(
    layers: readonly CutInLayer[],
    elements: readonly ElementRef<HTMLElement>[],
    wipes: readonly ElementRef<HTMLElement>[],
    crumbles: readonly ElementRef<HTMLElement>[],
    durationMs: number,
    loops: boolean,
    startOffsetMs: number
  ): void {
    this.clearHandles();
    if (durationMs < 1) return;

    const options: KeyframeAnimationOptions = {
      duration: durationMs,
      fill: 'both',
      iterations: loops ? Infinity : 1,
    };
    if (startOffsetMs > 0) options.delay = -startOffsetMs;
    this.builtOptions = options;

    for (let at = 0; at < layers.length; at++) {
      const element = elements[at]?.nativeElement;
      if (!element || !this.canAnimate(element)) continue;

      const layer = layers[at];
      this.handles.set(layer.identifier, element.animate(toWebAnimationFrames(layer, durationMs), options));

      // One element carries one clip-path, so what is let in rides on an element of its own.
      const wipeFrames = toWipeFrames(layer, durationMs);
      const wipeElement = wipes[at]?.nativeElement;
      if (wipeFrames.length > 1 && wipeElement) {
        this.wipeHandles.set(layer.identifier, wipeElement.animate(wipeFrames, options));
      }

      const crumbleFrames = toCrumbleFrames(layer, durationMs);
      const crumbleElement = crumbles[at]?.nativeElement;
      if (crumbleFrames.length > 1 && crumbleElement) {
        this.crumbleHandles.set(layer.identifier, crumbleElement.animate(crumbleFrames, options));
      }

      this.animateLetters(element, layer, durationMs, options);
    }
  }

  /**
   * Sets each letter of a text layer drawn a letter at a time going, on the same clock as the layer,
   * from keyframes worked out by `letterFrames` so the replay video draws the same.
   */
  private animateLetters(
    element: HTMLElement,
    layer: CutInLayer,
    durationMs: number,
    options: KeyframeAnimationOptions
  ): void {
    const letters = lettersIn(element);
    if (letters.length < 1) return;
    const window = layerWindow(layer, durationMs);
    const run = letterRunOf(layer, letters.length, window);
    const budget = clamp(Math.floor(LETTER_FRAME_BUDGET / letters.length), 30, 240);
    const handles = letters.map((letter) => {
      const frames = letterFrames(run, Number(letter.dataset['letterRank']), window, durationMs, budget);
      return letter.animate(
        frames.map((frame) => ({ ...frame })),
        options
      );
    });
    this.letterHandles.set(layer.identifier, handles);
    this.letterTargets.set(layer.identifier, letters);
  }

  /**
   * Stands the letters of every layer that is not animated where they belong: at the playhead in a
   * preview, and at rest, leaning as they were told, on a screen where nothing may move.
   */
  private holdStillLetters(): void {
    const layers = this.layers();
    const elements = this.layerElements();
    const durationMs = this.durationMs();
    const atMs = this.playing() ? null : this.playheadMs();
    for (let at = 0; at < layers.length; at++) {
      const element = elements[at]?.nativeElement;
      if (!element || this.handles.has(layers[at].identifier)) continue;
      this.paintStillLetters(element, layers[at], atMs, durationMs);
    }
  }

  /** Stands each letter of a layer as it stands `atMs` into the scene, or at rest where that is null. */
  private paintStillLetters(element: HTMLElement, layer: CutInLayer, atMs: number | null, durationMs: number): void {
    const letters = lettersIn(element);
    if (letters.length < 1) return;
    const window = layerWindow(layer, durationMs);
    const run = letterRunOf(layer, letters.length, window);
    for (const letter of letters) {
      const index = Number(letter.dataset['letterRank']);
      const pose = atMs === null ? letterAtRest(run.spec, index) : letterPoseAt(run, index, atMs - window.startMs);
      letter.style.transform = letterTransform(pose);
      letter.style.opacity = `${pose.opacity}`;
      letter.style.filter = pose.blurPx > 0 ? letterFilter(pose) : '';
    }
  }

  /**
   * Sets the letters of a moving text layer going again where its letters are no longer the ones set
   * going, as when words telling the time grow by a figure, and puts them at the moment the layer's own
   * animation stands. A letter that only shows another figure keeps its element and its animation, so
   * the letters carry on rather than coming on again from the start.
   */
  private followChangedLetters(): void {
    const options = this.builtOptions;
    if (!options) return;
    const layers = this.layers();
    const elements = this.layerElements();
    const durationMs = this.durationMs();
    for (let at = 0; at < layers.length; at++) {
      const layer = layers[at];
      const handle = this.handles.get(layer.identifier);
      const targets = this.letterTargets.get(layer.identifier);
      const element = elements[at]?.nativeElement;
      if (!handle || !targets || !element) continue;
      const letters = lettersIn(element);
      if (letters.length === targets.length && letters.every((letter, rank) => letter === targets[rank])) continue;

      for (const stale of this.letterHandles.get(layer.identifier) ?? []) stopAnimation(stale);
      this.letterHandles.delete(layer.identifier);
      this.letterTargets.delete(layer.identifier);
      this.animateLetters(element, layer, durationMs, options);
      for (const letter of this.letterHandles.get(layer.identifier) ?? []) {
        letter.currentTime = handle.currentTime;
        if (handle.playState === 'paused') letter.pause();
      }
    }
  }

  /**
   * Writes the words telling the time again each second while a layer shown has one, on the second
   * of this showing, and sets nothing going for a cut-in without one. The clock stops with the stage.
   */
  private keepClock(): void {
    effect((onCleanup) => {
      if (!this.tellsTime()) return;
      const fromMs = this.clockSpan()?.shownAtMs ?? 0;
      let timer: ReturnType<typeof setTimeout>;
      const next = () => {
        const intoMs = (((Date.now() - fromMs) % CLOCK_TICK_MS) + CLOCK_TICK_MS) % CLOCK_TICK_MS;
        timer = setTimeout(() => {
          this.clockNow.set(Date.now());
          next();
        }, CLOCK_TICK_MS - intoMs);
      };
      next();
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** Lets the animations run, or holds every one of them at the same moment. */
  private runTo(
    playing: boolean,
    playheadMs: number,
    layers: readonly CutInLayer[],
    elements: readonly ElementRef<HTMLElement>[],
    durationMs: number,
    startOffsetMs: number
  ): void {
    for (let at = 0; at < layers.length; at++) {
      const layer = layers[at];
      const handle = this.handles.get(layer.identifier);

      if (!handle) {
        const element = elements[at]?.nativeElement;
        if (element) {
          this.paintStill(element, layer, playing ? startOffsetMs : playheadMs, durationMs);
          this.paintStillLetters(element, layer, playing ? null : playheadMs, durationMs);
        }
        continue;
      }

      const outlines = [
        this.wipeHandles.get(layer.identifier),
        this.crumbleHandles.get(layer.identifier),
        ...(this.letterHandles.get(layer.identifier) ?? []),
      ];
      if (playing) {
        handle.play();
        for (const outline of outlines) outline?.play();
        continue;
      }
      handle.pause();
      handle.currentTime = playheadMs;
      for (const outline of outlines) {
        if (!outline) continue;
        outline.pause();
        outline.currentTime = playheadMs;
      }
    }
    this.scrambleLetters(playing, playheadMs, layers, elements, durationMs);
  }

  /**
   * Writes the glyphs every decoding layer's letters show: as they show at the playhead in a preview,
   * along the layer's own animation where it plays, and as their own letters where nothing may move or
   * there is no animation to follow.
   */
  private scrambleLetters(
    playing: boolean,
    playheadMs: number,
    layers: readonly CutInLayer[],
    elements: readonly ElementRef<HTMLElement>[],
    durationMs: number
  ): void {
    this.scrambler.stop();
    const moving = untracked(this.motion.enabled);
    const loops = untracked(this.loops);
    for (let at = 0; at < layers.length; at++) {
      const layer = layers[at];
      const element = elements[at]?.nativeElement;
      if (!element || letterMotionOf(layer.letterMotion) !== 'decode') continue;
      const letters = lettersIn(element);
      if (letters.length < 1) continue;
      const window = layerWindow(layer, durationMs);
      const target = {
        run: letterRunOf(layer, letters.length, window),
        seed: scrambleSeedOf(layer.text),
        startMs: window.startMs,
        letters,
      };
      const handle = this.handles.get(layer.identifier);
      if (!moving) this.scrambler.paint(target, null);
      else if (!playing) this.scrambler.paint(target, playheadMs);
      else if (handle) this.scrambler.follow(target, () => sceneMsOf(handle, durationMs), loops);
      else this.scrambler.paint(target, null);
    }
  }

  /** Draws one moment with no animation at all, for a still preview or a quiet screen. */
  private paintStill(element: HTMLElement, layer: CutInLayer, ms: number, durationMs: number): void {
    const sample = sampleLayerAt(layer, ms, durationMs);
    element.style.transform = layerTransform(sample);
    element.style.opacity = `${sample.visible ? sample.opacity : 0}`;
    element.style.filter = layerFilter(sample);
  }

  private canAnimate(element: HTMLElement): boolean {
    return this.motion.enabled() && typeof element.animate === 'function';
  }

  private clearHandles(): void {
    for (const handle of this.handles.values()) stopAnimation(handle);
    this.handles.clear();
    for (const handle of this.wipeHandles.values()) stopAnimation(handle);
    this.wipeHandles.clear();
    for (const handle of this.crumbleHandles.values()) stopAnimation(handle);
    this.crumbleHandles.clear();
    for (const handles of this.letterHandles.values()) for (const handle of handles) stopAnimation(handle);
    this.letterHandles.clear();
    this.letterTargets.clear();
    this.builtOptions = null;
  }

  private watchHostSize(): void {
    this.destroyRef.onDestroy(observeSize(this.elementRef.nativeElement, (size) => this.hostSize.set(size)));
  }
}

/** The elements of a layer's letters, in reading order. */
function lettersIn(element: HTMLElement): HTMLElement[] {
  return [...element.querySelectorAll<HTMLElement>('[data-letter-rank]')];
}

/** What a layer's letters are posed by, with as many letters as it shows, over its time on screen. */
function letterRunOf(layer: CutInLayer, count: number, window: { startMs: number; endMs: number }): LetterRun {
  return {
    spec: letterSpecOf(layer),
    count,
    sizePx: layer.fontSizePx,
    onScreenMs: window.endMs - window.startMs,
  };
}

/**
 * Where in the scene an animation run over the whole of it stands now, in ms, as far into the
 * scene's current turn as it has gone; null where it stands nowhere, as once it is cancelled.
 */
function sceneMsOf(handle: Animation, durationMs: number): number | null {
  const progress = handle.effect?.getComputedTiming().progress;
  return typeof progress === 'number' ? progress * durationMs : null;
}

/** Stops an animation, with a hand under the promise that says when it ended. */
function stopAnimation(handle: Animation): void {
  handle.finished.catch(() => undefined);
  handle.cancel();
}
