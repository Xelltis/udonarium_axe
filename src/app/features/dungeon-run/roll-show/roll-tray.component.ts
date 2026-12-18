import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { ROLL_ASPECT, type RollOnShow } from '@axe/application/adventure/roll-show.service';
import { DiceRenderService } from '@axe/application/dice/dice-render.service';
import { DiceThrowService } from '@axe/application/dice/dice-throw.service';
import { seenInFrame } from '@axe/domain/dice/dice-3d/frame-view';
import type { Vec3 } from '@axe/domain/dice/dice-3d/rotation';
import { FRAME_STRIDE } from '@axe/infrastructure/dice-3d/dice-physics-message';

/** How wide the shade over a die that does not count is, in the measure dice are thrown in. */
const SHADE_WIDTH = 2.5;

/** Where a die lies in the picture it is drawn in, and how wide it is shaded, in CSS pixels. */
interface Spot {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/**
 * The dice of a roll as they fall, with nothing under them but the table: drawn in a picture larger than
 * the room they are given, and laid so that they come to rest in the middle of it wherever they were thrown to.
 * One of two that does not count is shaded once they have.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'roll-tray',
  templateUrl: './roll-tray.component.html',
  host: {
    class: 'relative block shrink-0',
    '[style.height.px]': 'height()',
    '[style.width.px]': 'across()',
  },
})
export class RollTrayComponent {
  private readonly throws = inject(DiceThrowService);
  private readonly renderer = inject(DiceRenderService);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  readonly roll = input.required<RollOnShow>();
  /** How high the picture they are drawn in is, which says how large they are, in CSS pixels. */
  readonly drawn = input.required<number>();
  /** The room they are given, in CSS pixels: no less across than this, and more where they come to lie farther apart. */
  readonly height = input.required<number>();
  readonly room = input.required<number>();

  /** The picture they are drawn in, in CSS pixels. */
  protected readonly picture = computed(() => {
    const height = this.drawn();
    return { width: Math.round(height * ROLL_ASPECT), height };
  });
  private readonly key = computed(() => this.roll().key);
  private readonly thrown = computed(() => this.throws.throws().get(this.key()) ?? null);
  private readonly result = computed(() => this.thrown()?.result ?? null);

  /** Where each die lies once it has come to rest. */
  private readonly spots = computed<readonly Spot[]>(() => {
    const result = this.result();
    if (!result) return [];
    const { tray } = this.roll();
    const { width, height } = this.picture();
    const last = (result.frameCount - 1) * result.landed.length * FRAME_STRIDE;
    const at = (point: Vec3): { x: number; y: number } => {
      const { x, y } = seenInFrame(point, tray, ROLL_ASPECT);
      return { x: x * width, y: y * height };
    };
    return result.landed.map((_, index) => {
      const from = last + index * FRAME_STRIDE;
      const [x, y, z] = result.frames.subarray(from, from + 3);
      return { ...at([x, y, z]), size: at([x + SHADE_WIDTH / 2, y, z]).x - at([x - SHADE_WIDTH / 2, y, z]).x };
    });
  });

  /** The middle of where they lie in the picture, and how far apart they do, in CSS pixels. */
  private readonly lie = computed(() => {
    const { width, height } = this.picture();
    const spots = this.spots();
    if (spots.length < 1) return { x: width / 2, y: height / 2, apart: 0 };
    const [left, right] = endsOf(spots.map(({ x }) => x));
    const [top, foot] = endsOf(spots.map(({ y }) => y));
    return { x: (left + right) / 2, y: (top + foot) / 2, apart: right - left + spots[0].size };
  });

  protected readonly across = computed(() => Math.max(this.room(), this.lie().apart));

  /** How far the picture is moved for its dice to lie in the middle of the room, in CSS pixels. */
  protected readonly moved = computed(() => {
    const { x, y } = this.lie();
    return { x: this.across() / 2 - x, y: this.height() / 2 - y };
  });

  /** The dice that do not count, once they have come to rest. */
  protected readonly shaded = computed(() =>
    this.thrown()?.phase === 'settled' ? this.spots().filter((_, at) => this.roll().told.dice[at]?.as === 'idle') : []
  );

  constructor() {
    effect((onCleanup) => {
      const stage = this.renderer.register(this.canvas().nativeElement, this.key());
      const { width, height } = this.picture();
      stage.resize(width, height);
      onCleanup(() => stage.release());
    });
  }
}

function endsOf(list: readonly number[]): [number, number] {
  return [Math.min(...list), Math.max(...list)];
}
