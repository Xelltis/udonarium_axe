import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import {
  FloorPicture,
  FloorPictureBox,
  floorPictureBoxOf,
  floorPictureLetGoAt,
} from '@axe/domain/tabletop/floor-picture';
import { FloorPictureMenuService } from '@axe/features/tabletop/floor-picture/floor-picture-menu.service';
import { MovableDirective, MovableOption } from '@axe/ui/directives/movable.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { RotableDirective, RotableOption } from '@axe/ui/directives/rotable.directive';
import { SelectableDirective } from '@axe/ui/directives/selectable.directive';
import { HudPlaceDirective } from '@axe/ui/tabletop/hud-place.directive';
import { setupMovableRotableForPiece } from '@axe/ui/tabletop/setup-tabletop-piece';
import type { TurnStand } from '@axe/ui/tabletop/turn-frame/turn-frame.component';
import { TurnFrameComponent } from '@axe/ui/tabletop/turn-frame/turn-frame.component';

/**
 * A picture laid on the floor that this seat may take hold of, on the screen over the table's canvas
 * where the canvas draws it: moved over the floor alone, turned by the frame round it, opened by a
 * right click. It shows no name and no detail of its own when the pointer rests on it.
 *
 * The table lays one only for a picture this seat may take (see `FloorPictureService.canTake`); any
 * other is pressed as the bare table is, which needs nothing on the screen.
 */
@Component({
  selector: 'floor-picture',
  templateUrl: './floor-picture.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReloadNoticeDirective,
    TurnFrameComponent,
    HudPlaceDirective,
    MovableDirective,
    RotableDirective,
    SelectableDirective,
  ],
  host: {
    class: 'block',
    '[attr.data-object-id]': 'picture().identifier',
    '(dragstart)': 'onDragstart($event)',
    '(contextmenu)': 'onContextMenu($event)',
  },
})
export class FloorPictureComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);
  private readonly transient = inject(TransientPlacementService);
  private readonly menus = inject(FloorPictureMenuService);

  readonly picture = input.required<FloorPicture>();
  readonly movableOption = signal<MovableOption>({});
  readonly rotableOption = signal<RotableOption>({});

  private readonly version = computed(() => this.objectChange.versionOf(this.picture().identifier)());

  /** How large a cell of the table is, in table pixels. */
  private readonly gridSize = computed(() => {
    const size = this.tabletop.gridSize();
    return size > 0 ? size : 50;
  });

  /** Where the picture lies before it is turned, in table pixels: where this seat holds it while it is dragged. */
  private readonly box = computed<FloorPictureBox>(() => {
    this.version();
    this.transient.version();
    const picture = this.picture();
    const box = floorPictureBoxOf(picture, this.gridSize());
    const held = this.transient.placementOf(picture.identifier);
    return held ? { ...box, x: held.x, y: held.y } : box;
  });

  /** Where the picture lies for the frame that turns it: its outline on the floor, turned about its middle. */
  protected readonly turnStand = computed<TurnStand>(() => {
    const box = this.box();
    return {
      surface: 'floor',
      height: 0,
      foot: {
        left: box.x,
        top: box.y,
        width: box.width,
        depth: box.height,
        pivot: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        rotateDeg: Number(this.picture().rotate) || 0,
      },
    };
  });

  constructor() {
    setupMovableRotableForPiece(this, {
      target: this.picture,
      floorOnly: true,
      footprint: (picture) => {
        const box = floorPictureBoxOf(picture, this.gridSize());
        return { width: box.width, height: box.height };
      },
      snapToSquare: (picture, at) => {
        const box = floorPictureBoxOf(picture, this.gridSize());
        return floorPictureLetGoAt(at, box, Number(picture.rotate) || 0, {
          gridType: this.tabletop.currentTable.gridType,
          gridSize: this.gridSize(),
        });
      },
      turnsAbout: () => {
        const box = this.box();
        return { surface: 'floor', x: box.x + box.width / 2, y: box.y + box.height / 2, height: 0 };
      },
    });
  }

  protected onMove(): void {
    SoundEffect.play(PresetSound.cardPick);
  }

  protected onMoved(): void {
    SoundEffect.play(PresetSound.cardPut);
  }

  protected onDragstart(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
  }

  protected onContextMenu(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    this.menus.open(this.picture());
  }
}
