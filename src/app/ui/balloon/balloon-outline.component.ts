import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import type { BalloonShape } from '@axe/domain/chat/balloon-shape';
import type { VnBalloonReach } from '@axe/domain/visual-novel/vn-balloon-reach';
import { balloonWordsScale } from '@axe/ui/balloon/balloon-look';
import { balloonOutline } from '@axe/ui/balloon/balloon-outline';
import type { BalloonBox } from '@axe/ui/balloon/balloon-types';

/** A balloon as full as one gets, in letters, which is what the room beside a balloon is left for. */
const FULL_BOX = { width: 22, height: 8 } as const;

/** How far what a balloon reaches may be off before it is put elsewhere for it, in px. */
const REACH_SLACK_PX = 1;

/** What the box of a balloon has to be wide enough for: its words, and the name over them. */
const FIT_SELECTOR = '[data-balloon-fit]';

/** How much wider than its widest line a box may be before it is drawn in, in px. */
const FIT_SLACK_PX = 2;

const NO_REACH: VnBalloonReach = { side: 0, above: 0, below: 0 };

/**
 * The outline of a balloon, drawn behind the words of the box it is put in, in the shape the words are
 * said in: spikes round a shout, a cloud round a thought. The box has to be one things are placed in
 * (`relative`), and what stands in it over the outline placed itself; the outline follows the box as it
 * is laid out, and as its words grow or are written otherwise.
 *
 * A box whose words take several lines is drawn in to the widest of them, which a box broken into even
 * lines is left wider than. That is read of the inline elements marked `data-balloon-fit`.
 *
 * What the shape reaches out of the box is told (`reach`), for the box to be put so that a tail ends where
 * the speaker is and a spike covers nobody's face.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-balloon-outline',
  templateUrl: './balloon-outline.component.html',
  host: {
    class: 'pointer-events-none absolute top-1/2 left-1/2 block size-0',
    'aria-hidden': 'true',
    '[attr.data-balloon-shape]': 'shape()',
  },
})
export class BalloonOutlineComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly shape = input.required<BalloonShape>();
  /** What the balloon is of, such as its line: balloons of different lines are uneven each in its own way. */
  readonly of = input<string | number>('');
  /** Whether it casts a shadow on what is behind it. */
  readonly shaded = input(true);
  /** The colour its body is filled with in place of the shape's own, as `#rrggbb`; the shape's own where empty. */
  readonly ground = input('');

  private readonly box = signal<BalloonBox | null>(null, {
    equal: (a, b) => a?.width === b?.width && a?.height === b?.height && a?.letter === b?.letter,
  });

  private readonly tailAt = signal(0);

  private readonly outline = computed(() => {
    const box = this.box();
    if (!box) return null;
    const letter = box.letter * balloonWordsScale(this.shape());
    return balloonOutline(this.shape(), { ...box, letter, tailAt: this.tailAt() }, seedOf(this.of()), this.ground());
  });

  protected readonly strokes = computed(() => this.outline()?.strokes ?? []);

  /** How far the shape reaches out of the box; nothing until it is drawn. */
  readonly reach = computed<VnBalloonReach>(() => this.outline()?.reach ?? NO_REACH, {
    equal: (a, b) =>
      Math.abs(a.side - b.side) <= REACH_SLACK_PX &&
      Math.abs(a.above - b.above) <= REACH_SLACK_PX &&
      Math.abs(a.below - b.below) <= REACH_SLACK_PX,
  });

  /**
   * How far the shape reaches to either side of a box as full as one gets, which does not change with
   * the words, so a box may be held to what it leaves of its room without its width then changing it.
   */
  readonly fullReach = computed(() => {
    const letter = (this.box()?.letter ?? 0) * balloonWordsScale(this.shape());
    if (letter <= 0) return 0;
    const box = { width: FULL_BOX.width * letter, height: FULL_BOX.height * letter, letter };
    return balloonOutline(this.shape(), box, 0).reach.side;
  });

  constructor() {
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measure());
    afterNextRender(() => {
      this.measure();
      if (this.host.parentElement) sized?.observe(this.host.parentElement);
    });
    inject(DestroyRef).onDestroy(() => sized?.disconnect());
  }

  /** Has the tail grow out so far to the right of the middle of the box, in px, where the box was slid off its speaker. */
  pointAt(across: number): void {
    this.tailAt.set(Math.round(across));
  }

  private measure(): void {
    const box = this.host.parentElement;
    if (!box) return;
    const letter = parseFloat(getComputedStyle(box).fontSize);
    if (!(letter > 0)) return this.box.set(null);
    drawIn(box, letter);
    const { offsetWidth: width, offsetHeight: height } = box;
    this.box.set(width > 0 && height > 0 ? { width, height, letter } : null);
  }
}

function drawIn(box: HTMLElement, letter: number): void {
  box.style.width = '';
  const held = [...box.querySelectorAll<HTMLElement>(FIT_SELECTOR)];
  const spare = Math.min(...held.map((element) => (element.parentElement?.clientWidth ?? 0) - element.offsetWidth));
  if (held.length > 0 && spare > FIT_SLACK_PX) box.style.width = `${(box.offsetWidth - spare + 1) / letter}em`;
}

function seedOf(of: string | number): number {
  return [...`${of}`].reduce((seed, letter) => (seed * 31 + (letter.codePointAt(0) ?? 0)) >>> 0, 7);
}
