import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { alikeIn } from '@axe/domain/map-editor/thing-look';
import { placeableModelIconUrl, placeableModelLabelKey } from '@axe/domain/tabletop/placeable-models';
import {
  type BarChoice,
  type BarDeed,
  MapEditorFloatBarComponent,
} from '@axe/features/map-editor/editor/map-editor-float-bar.component';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { MapEditorThings } from '@axe/features/map-editor/editor/map-editor-things';
import { TranslocoModule } from '@jsverse/transloco';

/** How far a press of the bar turns things, in degrees, and how much larger or smaller it makes them. */
const TURN_DEG = 45;
const SIZE_BY = 1.18;
/** How far over the things the bar floats, and the room it takes over them, in pixels. */
const OVER_PX = 20;
const BAR_PX = 40;
/** How much more of it the row of variants to choose between takes. */
const CHOICES_PX = 42;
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
  imports: [TranslocoModule, MapEditorFloatBarComponent],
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

  protected readonly deeds = computed<readonly BarDeed[]>(() => {
    const { things } = this;
    const key = (id: string) => `feature.mapEditor.things.${id}`;
    const grouped = things.isGrouped();
    const pinned = things.arePinned() === true;
    // Those held where they are do not turn, grow or go away.
    const disabled = things.loose().length < 1;
    return [
      {
        id: 'turnLeft',
        icon: 'rotate_left',
        labelKey: key('turnLeft'),
        disabled,
        run: () => things.turn(-TURN_DEG),
      },
      {
        id: 'turnRight',
        icon: 'rotate_right',
        labelKey: key('turnRight'),
        disabled,
        run: () => things.turn(TURN_DEG),
      },
      { id: 'smaller', icon: 'remove', labelKey: key('smaller'), disabled, run: () => things.resize(1 / SIZE_BY) },
      { id: 'larger', icon: 'add', labelKey: key('larger'), disabled, run: () => things.resize(SIZE_BY) },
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
      {
        id: 'remove',
        icon: 'delete',
        labelKey: key('remove'),
        disabled,
        apart: true,
        takesAway: true,
        run: () => things.remove(),
      },
    ];
  });

  /** The colours or states what is picked comes in. */
  protected readonly variants = computed<readonly BarChoice[]>(() => {
    const { things } = this;
    const worn = alikeIn(things.picked(), ({ look }) => bundledNameOf(look.model));
    return things.variants().map((model) => ({
      id: model.id,
      picture: placeableModelIconUrl(model.id),
      labelKey: placeableModelLabelKey(model.id),
      on: model.id === worn,
      run: () => things.vary(model),
    }));
  });

  /** What is picked as the bar names it: the thing's own name, or how many there are. */
  protected readonly single = computed(() => {
    const picked = this.things.picked();
    return picked.length === 1 ? picked[0] : null;
  });

  /** Where the bar would stand over the map: over the middle of what is picked, or under it where there is no room over it. */
  protected readonly over = computed(() => {
    const picked = this.things.picked();
    if (picked.length < 1) return null;
    const tall = BAR_PX + (this.variants().length > 0 ? CHOICES_PX : 0);
    const seenAt = this.placeOf();
    if (seenAt) {
      const liftOf = this.liftOf();
      const tops = picked.map((thing) => seenAt(thing.x, thing.y, thing.lift + liftOf(thing) + thing.look.height));
      const across = tops.map(({ x }) => x);
      const y = Math.min(...tops.map((top) => top.y)) - OVER_PX - tall;
      return { x: (Math.min(...across) + Math.max(...across)) / 2, y: Math.max(4, y), isUnder: false };
    }
    const reach = picked.map(({ x, y, width, depth }) => ({ x, y, out: Math.hypot(width, depth) / 2 }));
    const across = reach.map(({ x }) => x);
    const middle = (Math.min(...across) + Math.max(...across)) / 2;
    const top = this.state.shownAt(middle, Math.min(...reach.map(({ y, out }) => y - out)));
    const bottom = this.state.shownAt(middle, Math.max(...reach.map(({ y, out }) => y + out)));
    const over = top.y - OVER_PX - tall;
    const isUnder = over < -BAR_PX / 2;
    return { x: top.x, y: isUnder ? bottom.y + OVER_PX : over, isUnder };
  });

  /** Where the knob stands: out in front of the thing. */
  protected readonly knob = computed(() => {
    const thing = this.single();
    if (!thing || thing.pinned) return null;
    const turn = (thing.turn * Math.PI) / 180;
    const seenAt = this.placeOf();
    if (seenAt) {
      const far = thing.depth / 2 + KNOB_CELLS;
      return seenAt(thing.x - Math.sin(turn) * far, thing.y + Math.cos(turn) * far, thing.lift + this.liftOf()(thing));
    }
    const far = thing.depth / 2;
    const edge = this.state.shownAt(thing.x - Math.sin(turn) * far, thing.y + Math.cos(turn) * far);
    return { x: edge.x - Math.sin(turn) * KNOB_PX, y: edge.y + Math.cos(turn) * KNOB_PX };
  });
}
