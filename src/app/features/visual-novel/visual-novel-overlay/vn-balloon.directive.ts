import { DOCUMENT } from '@angular/common';
import { afterEveryRender, Directive, ElementRef, inject, input } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { VnBalloonAnchor } from '@axe/features/visual-novel/visual-novel-overlay/vn-balloon-anchor';
import { roomClearOf, screenEdgeBoxes } from '@axe/ui/screen-edge';

/** How far a balloon keeps in from what stands at the edges of the screen, and from the edges themselves, in px. */
const ROOM_GAP_PX = 8;

/** Marks the text of a balloon, which scrolls in the box where the line is too long for the room. */
export const VN_BALLOON_TEXT_ATTRIBUTE = 'data-vn-balloon-text';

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
 * over it at the edges of the screen (see `SCREEN_EDGE_ATTRIBUTE`), and is measured again after every
 * render and as the window is resized: the menu brought out or put away, a panel docked or a bar
 * moved is followed. `styles/visual-novel.css` (`.vn-balloon`) slides the box along into the room,
 * keeps the tail where the balloon stands, raises the box over what stands at the foot, and has a
 * line too long for the room scroll in the box under its top.
 *
 * While the line is typed out, the end of it is kept in sight.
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

  /** Whether the line in the balloon is being typed out, the end of it kept in sight as it grows. */
  readonly typing = input(false, { alias: 'appVnBalloonTyping' });

  constructor() {
    afterEveryRender({
      earlyRead: () => this.roomNow(),
      write: (room) => this.writeRoom(room),
      mixedReadWrite: () => {
        if (this.typing()) this.followTyping();
      },
    });
  }

  /** Measures the room, and hands it to the balloon's styles where it has changed. */
  protected keepToRoom(): void {
    this.writeRoom(this.roomNow());
  }

  private roomNow(): RoomStyle {
    const range = this.dock.tableRange();
    const room = roomClearOf(range, screenEdgeBoxes(this.document), ROOM_GAP_PX);
    return {
      left: `${room.left}px`,
      right: `${room.right}px`,
      bottom: `${range.bottom - room.bottom}px`,
      top: `${range.bottom - room.top}px`,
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

  private followTyping(): void {
    for (const text of this.element.querySelectorAll<HTMLElement>(`[${VN_BALLOON_TEXT_ATTRIBUTE}]`)) {
      text.scrollTop = text.scrollHeight;
    }
  }
}

/**
 * Whether a turn of the wheel over a balloon scrolls its text rather than moving through the lines:
 * over the text of a line too long for the balloon, with more of it the way the wheel turns.
 */
export function wheelScrollsBalloonText(event: WheelEvent): boolean {
  const text = event.target instanceof Element ? event.target.closest(`[${VN_BALLOON_TEXT_ATTRIBUTE}]`) : null;
  if (!text || event.deltaY === 0) return false;
  const further = event.deltaY < 0 ? text.scrollTop : text.scrollHeight - text.clientHeight - text.scrollTop;
  return further >= 1;
}
