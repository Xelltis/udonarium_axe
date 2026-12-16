import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject } from '@angular/core';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { markFitsInside } from '@axe/domain/tabletop/board-switch/mark-on-face';
import { drawnScaleAt, pageOfTablePoint, tableRayOfPage } from '@axe/domain/tabletop/camera/table-camera';
import { FaintPressService } from '@axe/features/tabletop/board-switch/faint-press.service';
import { FaceMark, SwitchMark, SwitchMarksService } from '@axe/features/tabletop/board-switch/switch-marks.service';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';

/** How tall a mark is drawn, in pixels: a line of its type, and the padding and edging round it. */
const MARK_HEIGHT = 22;
/** How much wider than its label a mark is drawn, in pixels: the hand before it, and the padding and edging. */
const MARK_EDGING = 27;
/** The size of a mark's type, in pixels. */
const MARK_TYPE_PX = 11;

/** A thing's marks, as the screen has room for them. */
interface PlacedMarks {
  readonly owner: string;
  /** The marks listed under the thing's box: the whole thing's first, then those of faces with no room. */
  readonly listed: readonly SwitchMark[];
  /** The marks of the faces with room on them for their mark, as the camera sees them now. */
  readonly onFaces: readonly FaceMark[];
}

/** The mark of a switch on a thing the table draws no box round, where it is drawn on the screen. */
interface MarkOnScreen {
  readonly mark: SwitchMark;
  readonly left: number;
  readonly top: number;
}

/** The faint mark of a thing put out of sight, where it is drawn on the screen. */
interface FaintMarkOnScreen extends MarkOnScreen {
  readonly owner: string;
  /** The icon before its label: a pointing hand where a click presses its switch, else a closed eye. */
  readonly icon: string;
}

/**
 * The master's marks over everything on the table carrying a switch (`SwitchMarksService`), listed
 * under where the thing is drawn: the switch on the whole thing first, then those on its faces.
 * The mark of a face of a block turned to the camera, which the screen draws with room for it, sits
 * on the middle of the face instead; the faces a block turns to the camera never overlap on the
 * screen, nor reach out of its box, and so neither do the marks on them. A thing the table draws no
 * box round has its mark on its middle.
 *
 * Each thing's marks go with it as the thing and the camera move, drawn over it and under whatever
 * is drawn nearer, and let every press through to the table.
 */
@Component({
  selector: 'table-switch-marks',
  templateUrl: './table-switch-marks.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  imports: [HudPlaceDirective, NgTemplateOutlet],
})
export class TableSwitchMarksComponent {
  private readonly marks = inject(SwitchMarksService);
  private readonly faintPresses = inject(FaintPressService);
  private readonly camera = inject(TableCameraService);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private measure: CanvasRenderingContext2D | null | undefined;

  /** The things the table draws a box round, whose marks go with the box. */
  protected readonly boxed = computed<readonly PlacedMarks[]>(() => {
    const hosts = this.marks.marks().filter((host) => host.middle === null);
    const fits = hosts.some((host) => host.faces.length > 0) ? this.roomOnFaces() : null;
    return hosts.map((host) => {
      const onFaces = fits ? host.faces.filter(fits) : [];
      const elsewhere = host.faces.filter((mark) => !onFaces.includes(mark));
      return { owner: host.owner, listed: host.whole ? [host.whole, ...elsewhere] : elsewhere, onFaces };
    });
  });

  /**
   * The faint marks of the things put out of sight drawn by no shape of their own, at their middles
   * (`SwitchMarksService.faintMarks`): a click on one presses the switch on the whole thing, and a
   * right click opens its menu, as on any thing drawn faint.
   */
  protected readonly faintOnScreen = computed<readonly FaintMarkOnScreen[]>(() => {
    const faint = this.marks.faintMarks();
    if (faint.length < 1) return [];
    this.camera.version();
    const scene = this.camera.sceneMatrix();
    const layout = this.camera.layout;
    if (!scene || !layout) return [];
    const shown: FaintMarkOnScreen[] = [];
    for (const { owner, mark, pressable, middle } of faint) {
      if (drawnScaleAt(scene, middle.x, middle.y, middle.z) <= 0) continue;
      const page = pageOfTablePoint(scene, middle.x, middle.y, middle.z);
      shown.push({
        owner,
        mark,
        icon: pressable ? 'touch_app' : 'visibility_off',
        left: page.x - layout.left,
        top: page.y - layout.top,
      });
    }
    return shown;
  });

  /** Presses the switch of the thing a faint mark stands for. */
  protected pressFaint(owner: string, event: MouseEvent): void {
    event.stopPropagation();
    this.faintPresses.entryOf(owner)?.press(event);
  }

  /** Opens the menu of the thing a faint mark stands for. */
  protected openFaintMenu(owner: string, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.faintPresses.entryOf(owner)?.openMenu();
  }

  protected readonly onScreen = computed<readonly MarkOnScreen[]>(() => {
    const unboxed = this.marks.marks().filter((host) => host.middle !== null && host.whole !== null);
    if (unboxed.length < 1) return [];
    this.camera.version();
    const scene = this.camera.sceneMatrix();
    const layout = this.camera.layout;
    if (!scene || !layout) return [];
    const shown: MarkOnScreen[] = [];
    for (const host of unboxed) {
      const { x, y, z } = host.middle!;
      if (drawnScaleAt(scene, x, y, z) <= 0) continue;
      const page = pageOfTablePoint(scene, x, y, z);
      shown.push({ mark: host.whole!, left: page.x - layout.left, top: page.y - layout.top });
    }
    return shown;
  });

  /**
   * Whether the screen draws a face with room on it for its mark, as the camera sees the face now:
   * turned to the eye, wholly in front of it, and with the mark wholly inside it. Null before the
   * table draws a view, when no face has room.
   */
  private roomOnFaces(): ((mark: FaceMark) => boolean) | null {
    this.camera.version();
    const scene = this.camera.sceneMatrix();
    const inverse = this.camera.inverseSceneMatrix();
    if (!scene || !inverse) return null;
    return ({ face, label }) => {
      const { middle, outward, corners } = face;
      if ([middle, ...corners].some(({ x, y, z }) => drawnScaleAt(scene, x, y, z) <= 0)) return false;
      const centre = pageOfTablePoint(scene, middle.x, middle.y, middle.z);
      const sight = tableRayOfPage(inverse, centre.x, centre.y).direction;
      if (outward.x * sight.x + outward.y * sight.y + outward.z * sight.z >= 0) return false;
      const outline = corners.map(({ x, y, z }) => pageOfTablePoint(scene, x, y, z));
      return markFitsInside(outline, centre, this.widthOf(label), MARK_HEIGHT);
    };
  }

  /**
   * How wide a mark with this label is drawn, in pixels: the label in the type the marks are drawn
   * in, measured where the page can measure type, and reckoned from its letters where it cannot.
   */
  private widthOf(label: string): number {
    if (this.measure === undefined) {
      this.measure = document.createElement('canvas').getContext('2d');
      if (this.measure) this.measure.font = `${MARK_TYPE_PX}px ${getComputedStyle(this.host).fontFamily}`;
    }
    const drawn = this.measure?.measureText(label).width;
    return MARK_EDGING + (drawn ?? [...label].reduce((sum, letter) => sum + reckonedWidthOf(letter), 0));
  }
}

/** How wide a letter of a mark's label is reckoned to be drawn, in pixels: a full em for a wide letter. */
function reckonedWidthOf(letter: string): number {
  return letter.codePointAt(0)! >= 0x2e80 ? MARK_TYPE_PX : MARK_TYPE_PX * 0.6;
}
