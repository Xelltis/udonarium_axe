import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';
import { TranslocoModule } from '@jsverse/transloco';

/** How far a press of the bar turns things, in degrees, and how much larger or smaller it makes them. */
const TURN_DEG = 45;
const SIZE_BY = 1.18;
/** How far over the things the bar floats, and the room it takes over them, in pixels. */
const OVER_PX = 20;
const BAR_PX = 40;
/** About how wide the bar is, in pixels, and on a narrow panel, where it goes without its name. */
const BAR_WIDTH_PX = 360;
const NARROW_BAR_PX = 276;
/** How far beyond a thing the knob that turns it stands, in pixels. */
const KNOB_PX = 20;
/** The same on a map seen aslant, in cells. */
const KNOB_CELLS = 0.35;

/** One thing the bar does to the things picked. */
interface Deed {
  readonly id: string;
  readonly icon: string;
  readonly labelKey: string;
  readonly run: () => void;
  /** Whether it changes how the things stand, which those held where they are do not. */
  readonly moves?: boolean;
  /** Whether it is on, for one that is on or off. */
  readonly on?: boolean;
  /** Whether it stands apart from those before it. */
  readonly apart?: boolean;
}

/** Where the bar was moved to from where it would stand, in pixels, as it was left the last time. */
function offsetKept(): { x: number; y: number } {
  try {
    const { x, y } = JSON.parse(readLocal(STORAGE_KEYS.mapEditorBarOffset) ?? '{}') as { x?: unknown; y?: unknown };
    if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x + y)) return { x, y };
  } catch {
    return { x: 0, y: 0 };
  }
  return { x: 0, y: 0 };
}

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
  /** How wide what the bar stands over is, in pixels, for it to be kept within; as wide as may be where not told. */
  readonly room = input<number | null>(null);
  /** Whether the details of what is picked are laid open, for the button that lays them open and folds them. */
  readonly detailed = input(false);
  /** Asks for the details to be laid open, or folded. */
  readonly detailsAsked = output<void>();
  /** A pointer taking hold of the knob, which goes on to turn the thing by where it is dragged. */
  readonly knobTaken = output<PointerEvent>();

  protected readonly deeds = computed<readonly Deed[]>(() => {
    const { things } = this;
    const key = (id: string) => `feature.mapEditor.things.${id}`;
    const grouped = things.isGrouped();
    const pinned = things.arePinned() === true;
    return [
      {
        id: 'turnLeft',
        icon: 'rotate_left',
        labelKey: key('turnLeft'),
        moves: true,
        run: () => things.turn(-TURN_DEG),
      },
      {
        id: 'turnRight',
        icon: 'rotate_right',
        labelKey: key('turnRight'),
        moves: true,
        run: () => things.turn(TURN_DEG),
      },
      { id: 'smaller', icon: 'remove', labelKey: key('smaller'), moves: true, run: () => things.resize(1 / SIZE_BY) },
      { id: 'larger', icon: 'add', labelKey: key('larger'), moves: true, run: () => things.resize(SIZE_BY) },
      { id: 'copy', icon: 'content_copy', labelKey: key('copy'), apart: true, run: () => things.copy() },
      ...(things.picked().length > 1
        ? [
            {
              id: 'group',
              icon: 'link',
              labelKey: key(grouped ? 'ungroup' : 'group'),
              on: grouped,
              run: () => things.toggleGroup(),
            },
          ]
        : []),
      {
        id: 'pin',
        icon: pinned ? 'lock' : 'lock_open',
        labelKey: key(pinned ? 'unpin' : 'pin'),
        on: pinned,
        run: () => things.pin(!pinned),
      },
      {
        id: 'details',
        icon: 'tune',
        labelKey: 'feature.mapEditor.details.title',
        on: this.detailed(),
        run: () => this.detailsAsked.emit(),
      },
      { id: 'remove', icon: 'delete', labelKey: key('remove'), moves: true, apart: true, run: () => things.remove() },
    ];
  });

  private readonly body = injectPanelBodyFit();
  /** How far the bar was moved from where it would stand, which it keeps from one thing to the next. */
  private readonly offset = signal(offsetKept());
  private readonly page = inject(DOCUMENT);
  private gripping: AbortController | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.gripping?.abort());
  }

  /** Follows a pointer that took hold of the bar until it lets go, and remembers where it was left. */
  protected onGrip(press: PointerEvent): void {
    press.preventDefault();
    press.stopPropagation();
    this.gripping?.abort();
    const ends = new AbortController();
    this.gripping = ends;
    const was = this.offset();
    const heard = (event: PointerEvent) => {
      if (event.pointerId !== press.pointerId) return;
      this.offset.set({ x: was.x + event.clientX - press.clientX, y: was.y + event.clientY - press.clientY });
      if (event.type === 'pointermove') return;
      ends.abort();
      writeLocal(STORAGE_KEYS.mapEditorBarOffset, JSON.stringify(this.offset()));
    };
    for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) {
      this.page.addEventListener(type, heard, { signal: ends.signal });
    }
  }

  /** Puts the bar back right over what is picked. */
  protected settleBack(): void {
    this.offset.set({ x: 0, y: 0 });
    writeLocal(STORAGE_KEYS.mapEditorBarOffset, JSON.stringify(this.offset()));
  }

  private readonly pxPerCell = computed(() => {
    this.state.sceneTick();
    return this.state.current.cellPx * this.state.zoom();
  });

  /** What is picked as the bar names it: the thing's own name, or how many there are. */
  protected readonly single = computed(() => {
    const picked = this.things.picked();
    return picked.length === 1 ? picked[0] : null;
  });

  /** Where the bar stands: over what is picked, or as far from there as it was moved. */
  protected readonly at = computed(() => {
    const over = this.over();
    const { x, y } = this.offset();
    if (!over) return null;
    const half = (this.body().narrow ? NARROW_BAR_PX : BAR_WIDTH_PX) / 2;
    const room = this.room();
    const across = over.x + x;
    const held = room !== null && room > half * 2 ? Math.min(room - half, Math.max(half, across)) : across;
    return { x: held, y: over.y + y };
  });

  /** Where the bar would stand over the map: over the middle of what is picked, or under it where there is no room over it. */
  private readonly over = computed(() => {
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
    if (!thing || thing.pinned) return null;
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
