import { DOCUMENT } from '@angular/common';
import { afterEveryRender, Directive, ElementRef, inject, input } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { heightClearOver, roomClearOf } from '@axe/domain/ui/screen-box';
import { vnBalloonSpan } from '@axe/domain/visual-novel/vn-balloon-span';
import { VnBalloonAnchor } from '@axe/features/visual-novel/visual-novel-overlay/vn-balloon-anchor';
import { screenEdgeBoxes } from '@axe/infrastructure/ui/screen-boxes';

/** How far a balloon keeps in from what stands at the edges of the screen, and from the edges themselves, in px. */
const ROOM_GAP_PX = 8;

/**
 * The room a balloon is kept to, as its styles read it: its left and right edges from the left of the
 * screen, and its foot and top up from the foot of the screen, each a CSS length.
 */
interface RoomStyle {
  readonly left: string;
  readonly right: string;
  readonly bottom: string;
  readonly top: string;
}

/**
 * Puts the balloon of the line being read where its anchor says, kept to the room the screen leaves it.
 *
 * The room is the table's part of the screen (see `PanelDockService.tableRange`), less what stands
 * over it at the edges of the screen (see `SCREEN_EDGE_ATTRIBUTE`): across, whatever stands at its
 * sides; up and down, only what stands over or under the balloon where it is slid to across the
 * screen (see `heightClearOver`), so a widget in a far corner leaves the height over the balloon whole.
 * It is measured again after every render and as the window is resized: the menu brought out or put
 * away, a panel docked, a bar moved or the balloon grown wider is followed.
 * `styles/visual-novel.css` (`.vn-balloon`) slides the box along into the room, keeps the tail where
 * the balloon stands, raises the box over what stands at the foot, and keeps the box under the room's
 * top, the text of a line too long for it scrolling in the box (see `VnMessageTextDirective`).
 */
@Directive({
  selector: '[appVnBalloon]',
  host: {
    '[style.left.%]': 'anchor().left',
    '[style.--vn-speaker-x]': "anchor().left + 'vw'",
    '[style.--vn-balloon-foot]': 'anchor().bottom',
    '[style.--vn-balloon-reach-side]': "anchor().reach.side + 'px'",
    '[style.--vn-balloon-reach-above]': "anchor().reach.above + 'px'",
    '[style.--vn-balloon-reach-below]': "anchor().reach.below + 'px'",
    '(window:resize)': 'keepToRoom()',
  },
})
export class VnBalloonDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly dock = inject(PanelDockService);
  private written: RoomStyle | null = null;

  /** Where the balloon stands; see `vnBalloonAnchor`. */
  readonly anchor = input.required<VnBalloonAnchor>({ alias: 'appVnBalloon' });

  constructor() {
    afterEveryRender({
      earlyRead: () => this.roomNow(),
      write: (room) => this.writeRoom(room),
    });
  }

  /** Measures the room, and hands it to the balloon's styles where it has changed. */
  protected keepToRoom(): void {
    this.writeRoom(this.roomNow());
  }

  private roomNow(): RoomStyle {
    const range = this.dock.tableRange();
    const screen = this.dock.screen();
    const boxes = screenEdgeBoxes(this.document);
    const across = roomClearOf(range, boxes, ROOM_GAP_PX);
    const { left, reach } = this.anchor();
    const span = vnBalloonSpan((left / 100) * screen.width, this.element.offsetWidth + 2 * reach.side, across);
    const height = heightClearOver(range, boxes, span, ROOM_GAP_PX);
    return {
      left: `${across.left}px`,
      right: `${across.right}px`,
      bottom: `${screen.height - height.bottom}px`,
      top: `${screen.height - height.top}px`,
    };
  }

  private writeRoom(room: RoomStyle): void {
    const written = this.written;
    if (
      written?.left === room.left &&
      written.right === room.right &&
      written.bottom === room.bottom &&
      written.top === room.top
    ) {
      return;
    }
    this.written = room;
    const style = this.element.style;
    style.setProperty('--vn-room-left', room.left);
    style.setProperty('--vn-room-right', room.right);
    style.setProperty('--vn-room-bottom', room.bottom);
    style.setProperty('--vn-room-top', room.top);
  }
}
