import { DOCUMENT } from '@angular/common';
import { afterEveryRender, computed, contentChild, Directive, ElementRef, inject, input } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { heightClearOver, roomClearOf } from '@axe/domain/ui/screen-box';
import { EMOTION_MARK_RISE_PX } from '@axe/domain/visual-novel/vn-balloon-reach';
import { vnBalloonSpan } from '@axe/domain/visual-novel/vn-balloon-span';
import { VnBalloonAnchor } from '@axe/features/visual-novel/visual-novel-overlay/vn-balloon-anchor';
import { screenEdgeBoxes } from '@axe/infrastructure/ui/screen-boxes';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';
import { EmotionMarkComponent } from '@axe/ui/visual-novel/emotion-mark/emotion-mark.component';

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

/** The room, and how far the balloon's box is slid off its speaker to stay in it, in px to the left. */
interface BalloonStand {
  readonly room: RoomStyle;
  readonly slid: number;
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
 * `styles/visual-novel.css` (`.vn-balloon`) slides the box along into the room, raises it over what
 * stands at the foot, and keeps it under the room's top, the text of a line too long for it scrolling in
 * the box (see `VnMessageTextDirective`). The tail of its outline is pointed back to where the balloon
 * stands (`BalloonOutlineComponent.pointAt`).
 */
@Directive({
  selector: '[appVnBalloon]',
  host: {
    '[style.left.%]': 'anchor().left',
    '[style.--vn-speaker-x]': "anchor().left + 'vw'",
    '[style.--vn-balloon-foot]': 'anchor().bottom',
    '[style.--vn-balloon-reach-side.px]': 'outline()?.reach().side ?? 0',
    '[style.--vn-balloon-reach-above.px]': 'above()',
    '[style.--vn-balloon-reach-below.px]': 'outline()?.reach().below ?? 0',
    '[style.--vn-balloon-spread.px]': 'outline()?.fullReach() ?? 0',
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

  protected readonly outline = contentChild(BalloonOutlineComponent, { descendants: true });
  /** The mark over the box's corner, if the line carries one: the ！？ rises further than the rest. */
  private readonly mark = contentChild(EmotionMarkComponent, { descendants: true });
  protected readonly above = computed(() =>
    Math.max(this.mark()?.rise() ?? EMOTION_MARK_RISE_PX, this.outline()?.reach().above ?? 0)
  );

  constructor() {
    afterEveryRender({
      earlyRead: () => this.standNow(),
      write: (stand) => this.writeStand(stand),
    });
  }

  /** Measures the room, and hands it to the balloon's styles where it has changed. */
  protected keepToRoom(): void {
    this.writeStand(this.standNow());
  }

  private standNow(): BalloonStand {
    const range = this.dock.tableRange();
    const screen = this.dock.screen();
    const boxes = screenEdgeBoxes(this.document);
    const across = roomClearOf(range, boxes, ROOM_GAP_PX);
    const speaker = (this.anchor().left / 100) * screen.width;
    const side = this.outline()?.reach().side ?? 0;
    const span = vnBalloonSpan(speaker, this.element.offsetWidth + 2 * side, across);
    const height = heightClearOver(range, boxes, span, ROOM_GAP_PX);
    return {
      room: {
        left: `${across.left}px`,
        right: `${across.right}px`,
        bottom: `${screen.height - height.bottom}px`,
        top: `${screen.height - height.top}px`,
      },
      slid: speaker - (span.left + span.right) / 2,
    };
  }

  private writeStand({ room, slid }: BalloonStand): void {
    this.outline()?.pointAt(slid);
    this.writeRoom(room);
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
