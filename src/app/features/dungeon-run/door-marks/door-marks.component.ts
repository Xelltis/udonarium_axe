import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { blockOutlineOnPage, type PagePoint } from '@axe/domain/tabletop/world/page-boxes';
import { ThingPressService } from '@axe/features/dungeon-run/thing-press.service';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

/** How wide the round of a mark is, and how far over the top of its door it stands, in pixels. */
const MARK_ROUND_PX = 40;
const MARK_GAP_PX = 6;

/** The mark over a shut door in reach, where it is drawn on the page: its left edge, and its top. */
interface DoorMark {
  readonly door: Terrain;
  readonly left: number;
  readonly top: number;
}

/**
 * A mark over each shut door somebody this seat plays stands by (`AtHandService.doors`), over the middle of
 * where the door is drawn, that opens the door at a press however many stand before it, or says that it is
 * locked. The marks stand over the table and everything on it, the pieces and their names too, and go with the
 * door as the camera moves; those of doors out of the part of the screen the table is drawn in are left out,
 * and none are shown while something is carried. The door the mouse is over, on the table or on its mark, is
 * outlined where it is drawn.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'door-marks',
  templateUrl: './door-marks.component.html',
  host: { class: 'contents' },
})
export class DoorMarksComponent {
  private readonly atHand = inject(AtHandService);
  private readonly camera = inject(TableCameraService);
  private readonly dock = inject(PanelDockService);
  private readonly pick = inject(TablePickService);
  private readonly pointer = inject(PointerDeviceService);
  private readonly presses = inject(ThingPressService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  protected readonly zIndex = Z_TABLE_BANDS;
  /** The door whose mark the mouse is over, or null while it is over none. */
  protected readonly hovered = signal<Terrain | null>(null);
  protected readonly name = computed(() => this.say('open.doorMark'));
  protected readonly label = computed(() => this.say('open.door'));

  /** Where each shut door in reach is drawn on the page, as the camera sees it now, while nothing is carried. */
  private readonly outlines = computed<ReadonlyMap<Terrain, readonly PagePoint[]>>(() => {
    const doors = this.atHand.doors();
    if (doors.length < 1 || this.pointer.isDragging) return new Map();
    this.camera.version();
    const scene = this.camera.sceneMatrix();
    if (!scene) return new Map();
    const targets = this.pick.targetsOf(new Set(doors.map(({ identifier }) => identifier)));
    const outlines = new Map<Terrain, readonly PagePoint[]>();
    for (const door of doors) {
      const target = targets.find(({ id }) => id === door.identifier);
      const outline = target && blockOutlineOnPage(target, scene);
      if (outline) outlines.set(door, outline);
    }
    return outlines;
  });

  protected readonly marks = computed<readonly DoorMark[]>(() => {
    const range = this.dock.tableRange();
    return [...this.outlines()].flatMap(([door, outline]) => {
      const across = outline.map(({ x }) => x);
      const x = (Math.min(...across) + Math.max(...across)) / 2;
      const y = Math.min(...outline.map((point) => point.y));
      if (x < range.left || x > range.right || y < range.top || y > range.bottom) return [];
      return [{ door, left: x - MARK_ROUND_PX / 2, top: y - MARK_GAP_PX - MARK_ROUND_PX }];
    });
  });

  /** The outline of the door the mouse is over, as the points of a polygon, or null while it is over none. */
  protected readonly outline = computed(() => {
    const door = this.hovered() ?? this.presses.pointedDoor();
    const points = door && this.outlines().get(door);
    return points ? points.map(({ x, y }) => `${x},${y}`).join(' ') : null;
  });

  protected open(door: Terrain, event: MouseEvent): void {
    event.stopPropagation();
    this.hovered.set(null);
    this.presses.openDoor(door);
  }

  private say(key: string): string {
    return this.transloco.translate(`feature.dungeonRun.${key}`, {}, this.language());
  }
}
