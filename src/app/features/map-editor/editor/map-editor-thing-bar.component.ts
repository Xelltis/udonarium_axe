import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

/** How far a press of the bar turns things, in degrees, and how much larger or smaller it makes them. */
const TURN_DEG = 45;
const SIZE_BY = 1.18;
/** How far over the things the bar floats, and the room it takes over them, in pixels. */
const OVER_PX = 14;
const BAR_PX = 40;
/** How far beyond a thing the knob that turns it stands, in pixels. */
const KNOB_PX = 20;
/** The same on a map seen aslant, in cells. */
const KNOB_CELLS = 0.35;

/**
 * What can be done to the things picked, right over them on the map: the bar of buttons, and the knob
 * that turns a single one to face wherever it is dragged.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-thing-bar',
  templateUrl: './map-editor-thing-bar.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class MapEditorThingBarComponent {
  protected readonly things = inject(MapEditorThings);
  private readonly state = inject(MapEditorState);

  /** Whether a hand is carrying the things, while which the bar keeps out of its way. */
  readonly carrying = input(false);
  /** Where a point over the map shows, for a map not drawn from straight above: given in cells, its height last. */
  readonly placeOf = input<((x: number, y: number, z: number) => { x: number; y: number }) | null>(null);
  /** How far the ground lifts a thing where it stands, in cells, on a map not drawn from straight above. */
  readonly liftOf = input<(thing: SceneThing) => number>(() => 0);
  /** A pointer taking hold of the knob, which goes on to turn the thing by where it is dragged. */
  readonly knobTaken = output<PointerEvent>();

  protected readonly turnDeg = TURN_DEG;
  protected readonly sizeBy = SIZE_BY;

  private readonly pxPerCell = computed(() => {
    this.state.sceneTick();
    return this.state.current.cellPx * this.state.zoom();
  });

  /** What is picked as the bar names it: the thing's own name, or how many there are. */
  protected readonly single = computed(() => {
    const picked = this.things.picked();
    return picked.length === 1 ? picked[0] : null;
  });

  /** Where the bar stands over the map: over the middle of what is picked, or under it where there is no room over it. */
  protected readonly at = computed(() => {
    const picked = this.things.picked();
    if (picked.length < 1) return null;
    const px = this.pxPerCell();
    const seenAt = this.placeOf();
    if (seenAt) {
      const liftOf = this.liftOf();
      const tops = picked.map((thing) => seenAt(thing.x, thing.y, thing.lift + liftOf(thing) + thing.look.height));
      const across = tops.map(({ x }) => x);
      const y = Math.min(...tops.map((top) => top.y)) - OVER_PX - BAR_PX;
      return { x: (Math.min(...across) + Math.max(...across)) / 2, y: Math.max(4, y) };
    }
    const reach = picked.map(({ x, y, width, depth }) => ({ x, y, out: Math.hypot(width, depth) / 2 }));
    const top = Math.min(...reach.map(({ y, out }) => y - out)) * px;
    const bottom = Math.max(...reach.map(({ y, out }) => y + out)) * px;
    const left = Math.min(...reach.map(({ x }) => x)) * px;
    const right = Math.max(...reach.map(({ x }) => x)) * px;
    const over = top - OVER_PX - BAR_PX;
    return { x: (left + right) / 2, y: over >= -BAR_PX / 2 ? over : bottom + OVER_PX };
  });

  /** Where the knob stands: out in front of the thing. */
  protected readonly knob = computed(() => {
    const thing = this.single();
    if (!thing) return null;
    const px = this.pxPerCell();
    const turn = (thing.turn * Math.PI) / 180;
    const seenAt = this.placeOf();
    if (seenAt) {
      const far = thing.depth / 2 + KNOB_CELLS;
      return seenAt(thing.x - Math.sin(turn) * far, thing.y + Math.cos(turn) * far, thing.lift + this.liftOf()(thing));
    }
    const out = (thing.depth / 2) * px + KNOB_PX;
    return { x: thing.x * px - Math.sin(turn) * out, y: thing.y * px + Math.cos(turn) * out };
  });
}
