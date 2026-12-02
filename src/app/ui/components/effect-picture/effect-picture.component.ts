import {
  afterEveryRender,
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MotionService } from '@axe/application/ui/motion.service';
import { observeSize } from '@axe/core/util/observe-size';
import { pictureEffectsMove, pictureOpacity, readPictureEffects } from '@axe/domain/character/picture-effect';
import {
  colourMatrices,
  glowFilter,
  glowRing,
  type PictureTrack,
  pictureTracks,
  pictureTransform,
  rgbCss,
  stillPicture,
} from '@axe/ui/components/effect-picture/effect-picture-look';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';

/** How many pictures have been drawn with effects, for each to give its filter an id of its own. */
let picturesDrawn = 0;

/**
 * How a picture drawn with effects is framed: standing whole, as a portrait stands, its edge glowing
 * round its outline; or cut to a frame from its top, as an icon is, its edge a ring glowing inside
 * the frame.
 */
export type EffectPictureFraming = 'figure' | 'icon';

/** The animations a picture is playing, and what they were made from, to make them again with. */
interface Playing {
  readonly tracks: readonly PictureTrack[];
  readonly figure: HTMLElement;
  readonly tint: HTMLElement | null;
  readonly document: Document;
  readonly animations: readonly Animation[];
}

/**
 * A character's picture drawn with the effects kept on it: its colours changed, a colour laid over
 * it, its edge glowing, faded, moving and blinking, as `pictureEffectAt` says.
 *
 * Only a picture drawn with effects is drawn through this: one drawn without any is drawn as it was
 * before there were effects, so nothing is wrapped round it. The picture is given as its address, or,
 * given none, is what is put inside, as a model's canvas is, whose colours are changed by a filter.
 *
 * An icon holds still. A figure moves and blinks while it is asked to and motion is not stopped on
 * this screen (`MotionService`), every effect on the page in step with every other, the table's
 * included, and holds its still look otherwise. The moving effects are played by the browser from
 * keyframes made once, and are made again on the page of the window the picture is moved to.
 */
@Component({
  selector: 'ui-effect-picture',
  templateUrl: './effect-picture.component.html',
  host: { class: 'block', '[class.size-full]': 'isIcon()', '[class.w-fit]': '!isIcon()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SafePipe],
})
export class EffectPictureComponent {
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);

  /** The picture's address; empty to draw what is put inside instead. */
  readonly src = input('');
  /** The effects, as the code `writePictureEffects` writes. */
  readonly effects = input('');
  /** How the picture is framed: standing whole, or cut to a frame as an icon, which holds still. */
  readonly framing = input<EffectPictureFraming>('figure');
  /** Whether a figure moves and blinks, where this screen lets things move; it holds its still look otherwise. */
  readonly moving = input(false);
  /** The classes the picture itself is drawn with, its size among them. */
  readonly pictureClass = input('');
  /** How tall the picture is drawn, in pixels; null for as tall as its classes say. */
  readonly pictureHeightPx = input<number | null>(null);
  /** What the picture is of, for whoever cannot see it; empty for a picture that only adorns. */
  readonly alt = input('');

  /** The id of the filter that changes the colours of what is put inside. */
  protected readonly filterId = `effect-picture-${++picturesDrawn}`;
  private readonly figure = viewChild.required<ElementRef<HTMLElement>>('figure');
  private readonly tint = viewChild<ElementRef<HTMLElement>>('tint');
  /** The shorter side of the figure as it is laid out, in pixels; nought until it is. */
  private readonly side = signal(0);
  private playing: Playing | null = null;

  protected readonly isIcon = computed(() => this.framing() === 'icon');
  private readonly parsed = computed(() => readPictureEffects(this.effects()));
  private readonly still = computed(() => stillPicture(this.parsed()));
  /** The shorter side the glow is drawn for, followed only where the edge glows. */
  private readonly glowSide = computed(() => (this.still().glow > 0 ? this.side() : 0));
  /** The filter what is put inside wears to change its colours; empty for a picture given by its address. */
  private readonly ownFilter = computed(() => (this.src() ? '' : `url(#${this.filterId})`));

  protected readonly figureTransform = computed(() => (this.isIcon() ? null : pictureTransform(this.still()) || null));
  protected readonly figureOpacity = computed(() => {
    const opacity = pictureOpacity(this.still());
    return opacity < 1 ? opacity : null;
  });
  protected readonly figureFilter = computed(() => {
    const glow = this.isIcon() ? '' : glowFilter(this.still(), this.glowSide());
    return `${this.ownFilter()} ${glow}`.trim() || null;
  });
  protected readonly pictureFilter = computed(() => this.still().filter || null);
  protected readonly tinted = computed(() => this.src() !== '' && this.still().mix > 0);
  protected readonly tintColour = computed(() => rgbCss(this.still().mixRgb));
  protected readonly tintOpacity = computed(() => this.still().mix);
  protected readonly maskImage = computed(() => `url(${JSON.stringify(this.src())})`);
  protected readonly ring = computed(() => (this.isIcon() ? glowRing(this.still()) || null : null));
  protected readonly matrices = computed(() => colourMatrices(this.still()));

  /** Whether the picture moves and blinks now: a figure asked to, with effects that move, where motion is not stopped. */
  private readonly animated = computed(
    () => !this.isIcon() && this.moving() && this.motion.enabled() && pictureEffectsMove(this.parsed())
  );
  private readonly tracks = computed<readonly PictureTrack[]>(() =>
    this.animated() ? pictureTracks(this.parsed(), this.glowSide(), this.ownFilter()) : []
  );

  constructor() {
    afterRenderEffect(() => {
      const tracks = this.tracks();
      const figure = this.figure().nativeElement;
      const tint = this.tint()?.nativeElement ?? null;
      untracked(() => this.play(tracks, figure, tint));
    });
    afterEveryRender(() => {
      const playing = this.playing;
      if (playing && playing.figure.ownerDocument !== playing.document) {
        this.play(playing.tracks, playing.figure, playing.tint);
      }
    });
    afterNextRender(() => {
      if (this.isIcon()) return;
      const stop = observeSize(this.figure().nativeElement, (size) => this.side.set(Math.min(size.width, size.height)));
      this.destroyRef.onDestroy(stop);
    });
    this.destroyRef.onDestroy(() => this.stop());
  }

  private play(tracks: readonly PictureTrack[], figure: HTMLElement, tint: HTMLElement | null): void {
    this.stop();
    if (tracks.length === 0 || typeof figure.animate !== 'function') return;
    const document = figure.ownerDocument;
    const startTime = sharedClockOn(document);
    const animations: Animation[] = [];
    for (const track of tracks) {
      const target = track.part === 'tint' ? tint : figure;
      if (!target) continue;
      const animation = target.animate([...track.frames], { duration: track.periodMs, iterations: Infinity });
      animation.startTime = startTime;
      animations.push(animation);
    }
    this.playing = { tracks, figure, tint, document, animations };
  }

  private stop(): void {
    for (const animation of this.playing?.animations ?? []) cancelled(animation);
    this.playing = null;
  }
}

/** Cancels an animation, taking the refusal its `finished` answers being cancelled with as expected. */
function cancelled(animation: Animation): void {
  animation.finished.catch(() => undefined);
  animation.cancel();
}

/**
 * Where the clock of the page the app runs in stands at nought on the timeline of a document, which
 * counts from when its own page was opened: nought for the app's own page, and earlier for a window
 * opened from it, so that a picture moved out to one goes on in step with the rest.
 */
function sharedClockOn(document: Document): number {
  const own = document.defaultView?.performance?.timeOrigin;
  const shared = globalThis.performance?.timeOrigin;
  return typeof own === 'number' && typeof shared === 'number' ? shared - own : 0;
}
