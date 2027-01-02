import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { GroundBrushService, GroundBrushSettings } from '@axe/application/tabletop/ground-brush.service';
import { GroundStrokeService } from '@axe/application/tabletop/ground-stroke.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TableGroundPointService } from '@axe/application/tabletop/table-ground-point.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { GroundBrushKind } from '@axe/domain/tabletop/ground/ground-brush';
import { GROUND_PAINT_LAYERS, GroundPaintLayer } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { TableToolPress } from '@axe/features/tabletop/game-table/table-tool-press';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * One thing the band says the brush or the view is worked by: the ways it is done, each the keys or
 * the presses pressed together, and what it does.
 */
interface GuideItem {
  readonly ways: readonly (readonly string[])[];
  readonly does: string;
}

/** How the brush and the view are worked with the mouse and the keys. */
const MOUSE_GUIDE: readonly GuideItem[] = [
  { ways: [['drag']], does: 'shape' },
  { ways: [['arrows'], ['middleDrag']], does: 'move' },
  { ways: [['shift', 'leftRight'], ['rightDrag']], does: 'turn' },
  { ways: [['shift', 'upDown']], does: 'tilt' },
  { ways: [['wheel'], ['ctrl', 'upDown']], does: 'zoom' },
];

/**
 * How the brush and the view are worked with fingers: one shapes the ground, and a second hands both
 * to the view, which they turn, tilt and zoom together and move once one of them is lifted.
 */
const TOUCH_GUIDE: readonly GuideItem[] = [
  { ways: [['swipe']], does: 'shape' },
  { ways: [['twoThenOne']], does: 'move' },
  { ways: [['twist']], does: 'turn' },
  { ways: [['twoUpDown']], does: 'tilt' },
  { ways: [['pinch']], does: 'zoom' },
];

/**
 * The band the master shapes the ground of a table drawn on a canvas with, at the foot of the screen
 * while the ground brush is on: what the brush does, how wide and hard it is, what it paints, and the
 * stroke to take back. While it shows, a press on the table lays the brush where it lands on the
 * ground, from the press to its letting go, instead of whatever the press would do.
 */
@Component({
  selector: 'ground-brush-band',
  templateUrl: './ground-brush-band.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TableToolDirective, TranslocoModule],
})
export class GroundBrushBandComponent {
  private readonly brush = inject(GroundBrushService);
  private readonly strokes = inject(GroundStrokeService);
  private readonly history = inject(TableHistoryService);
  private readonly ground = inject(GroundService);
  private readonly groundPoint = inject(TableGroundPointService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly viewport = inject(ViewportService);

  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly settings = this.brush.settings;
  /** What the undo button takes back, the last stroke while the brush is all that is used; null for nothing. */
  protected readonly undoes = this.history.nextUndo;
  /** How many in the room see the table flat, their version knowing nothing of the ground. */
  protected readonly unaware = computed(() => this.ground.unawarePeers().length);
  protected readonly kinds: readonly GroundBrushKind[] = ['raise', 'lower', 'smooth', 'flatten', 'paint', 'erase'];
  protected readonly layers = GROUND_PAINT_LAYERS;
  /** How the brush and the view are worked, with a finger or with the mouse and the keys. */
  protected readonly guide = computed(() => (this.viewport.isTouch() ? TOUCH_GUIDE : MOUSE_GUIDE));
  /** Whether the strength reads as how high a raise or a cut goes, in cells, rather than as how far the rest go. */
  protected readonly strengthIsHeight = computed(() => {
    const kind = this.settings().kind;
    return kind === 'raise' || kind === 'lower';
  });
  /** The strength as the share of the way the rest take the ground, in hundredths. */
  protected readonly sharePercent = computed(() => Math.round(this.settings().strength * 100));
  /** Whether the band shows: the brush is on, for a master. */
  protected readonly shown = computed(() => this.brush.active() && this.rolePermission.canEditShared());

  /** Where the stroke under way laid its last dab; null while none is. */
  private last: { x: number; y: number } | null = null;

  constructor() {
    const presses = new TableToolPress({
      begin: (event) => this.beginStroke(event),
      goOn: (event) => this.lay(event),
      end: () => this.endStroke(),
      cancel: () => {
        this.last = null;
        this.strokes.cancel();
      },
    });
    effect((onCleanup) => {
      if (!this.shown()) return;
      const stop = presses.listen();
      onCleanup(() => {
        stop();
        this.endStroke();
      });
    });
    inject(DestroyRef).onDestroy(() => this.endStroke());
  }

  protected choose(change: Partial<GroundBrushSettings>): void {
    this.settings.update((settings) => ({ ...settings, ...change }));
  }

  protected chooseNumber(key: 'radius' | 'strength', event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value) && value > 0) this.choose({ [key]: value });
  }

  protected chooseLayer(layer: GroundPaintLayer): void {
    this.choose({ kind: 'paint', layer });
  }

  protected undo(): void {
    this.history.undo();
  }

  protected close(): void {
    this.brush.active.set(false);
  }

  /** Starts a stroke where a press on the table lands on the ground; false off it. */
  private beginStroke(event: PointerEvent): boolean {
    const at = this.groundPoint.at(event.clientX, event.clientY);
    if (!at) return false;
    this.last = at;
    this.strokes.begin(at.x, at.y);
    return true;
  }

  /** Lays the stroke on as the press moves, a dab each time it has gone a quarter of the brush. */
  private lay(event: PointerEvent): void {
    const at = this.groundPoint.at(event.clientX, event.clientY);
    if (!at || !this.last) return;
    if (Math.hypot(at.x - this.last.x, at.y - this.last.y) < this.settings().radius / 4) return;
    this.last = at;
    this.strokes.dab(at.x, at.y);
  }

  private endStroke(): void {
    if (!this.last) return;
    this.last = null;
    this.strokes.end();
  }
}
