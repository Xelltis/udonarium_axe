import { DOCUMENT } from '@angular/common';
import { afterEveryRender, contentChild, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { stageBalloonRoom } from '@axe/domain/chat/portrait-stage';
import { EMOTION_MARK_RISE_PX } from '@axe/domain/visual-novel/vn-balloon-reach';
import { vnBalloonSpan } from '@axe/domain/visual-novel/vn-balloon-span';
import { screenEdgeBoxes } from '@axe/infrastructure/ui/screen-boxes';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';
import { EmotionMarkComponent } from '@axe/ui/visual-novel/emotion-mark/emotion-mark.component';

/** How far a balloon keeps in from what stands at the edges of the table's part of the screen, in px. */
const ROOM_GAP_PX = 8;

/** Marks the picture of the portrait standing in a place on the stage, by the place's number. */
export const STAGE_PORTRAIT_ATTRIBUTE = 'data-portrait-pos';

/** Where a balloon stands, as the styles of `.vn-balloon` read it, each a CSS length. */
interface BalloonPlace {
  readonly speakerX: string;
  readonly foot: string;
  readonly side: string;
  readonly above: string;
  readonly below: string;
  readonly spread: string;
  readonly roomLeft: string;
  readonly roomRight: string;
  readonly roomBottom: string;
  readonly roomTop: string;
}

/**
 * Puts a balloon over the portrait standing in its place on the stage at the foot of the table, as
 * novel mode puts one over its speaker (see `styles/visual-novel.css`, `.vn-balloon`): its tail on the
 * middle of the picture, the foot of its box on the head, and the box slid along to stay on the stage
 * and clear of what stands at the edges of the screen beside it, raised over a bar standing at the foot
 * under it and kept under the bars at the top (see `stageBalloonRoom`).
 *
 * Measured from the picture as it is drawn after every render, and again as the picture or the stage
 * changes size, as a picture still loading does when it comes.
 */
@Directive({ selector: '[appStageBalloon]' })
export class StageBalloonDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dock = inject(PanelDockService);
  private readonly document = inject(DOCUMENT);
  private readonly sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.keepPlace());
  private watched: Element | null = null;
  private written: BalloonPlace | null = null;
  /** How far the box is slid off its speaker to stay on the stage, in px to the left. */
  private slid = 0;

  /** How the balloon is drawn round its box, which is what it reaches out of it by. */
  private readonly outline = contentChild(BalloonOutlineComponent, { descendants: true });
  /** The mark over the box's corner, if the line carries one: the ！？ rises further than the rest. */
  private readonly mark = contentChild(EmotionMarkComponent, { descendants: true });

  /** The place on the stage the balloon stands over. */
  readonly balloon = input.required<{ readonly pos: number }>({ alias: 'appStageBalloon' });
  /** The stage's band the portraits stand in, at the stage's foot. */
  readonly area = input.required<HTMLElement>({ alias: 'appStageBalloonArea' });

  constructor() {
    afterEveryRender({ earlyRead: () => this.placeNow(), write: (place) => this.write(place) });
    inject(DestroyRef).onDestroy(() => this.sized?.disconnect());
  }

  private keepPlace(): void {
    this.write(this.placeNow());
  }

  private placeNow(): BalloonPlace | null {
    const area = this.area();
    const { pos } = this.balloon();
    const portrait = area.querySelector(`[${STAGE_PORTRAIT_ATTRIBUTE}="${pos}"]`);
    this.watch(area, portrait);
    if (!portrait) return null;
    const stage = area.getBoundingClientRect();
    const picture = portrait.getBoundingClientRect();
    const { side, above, below } = this.outline()?.reach() ?? { side: 0, above: 0, below: 0 };
    const reach = { side, above: Math.max(this.mark()?.rise() ?? EMOTION_MARK_RISE_PX, above), below };
    const centre = picture.left + picture.width / 2;
    const width = this.element.offsetWidth + 2 * side;
    const room = stageBalloonRoom({
      stage,
      range: this.dock.tableRange(),
      boxes: screenEdgeBoxes(this.document, true),
      centre,
      head: picture.top,
      width,
      height: this.element.offsetHeight,
      reach,
      gap: ROOM_GAP_PX,
    });
    const speaker = centre - stage.left;
    const span = vnBalloonSpan(speaker, width, room);
    this.slid = speaker - (span.left + span.right) / 2;
    return {
      speakerX: `${speaker}px`,
      foot: `${room.foot}px`,
      side: `${reach.side}px`,
      above: `${reach.above}px`,
      below: `${reach.below}px`,
      spread: `${this.outline()?.fullReach() ?? 0}px`,
      roomLeft: `${room.left}px`,
      roomRight: `${room.right}px`,
      roomBottom: `${room.bottom}px`,
      roomTop: `${room.top}px`,
    };
  }

  /** Follows the sizes of the stage and of the picture the balloon stands over. */
  private watch(area: Element, portrait: Element | null): void {
    if (!this.sized || this.watched === portrait) return;
    this.sized.disconnect();
    this.sized.observe(area);
    if (portrait) this.sized.observe(portrait);
    this.watched = portrait;
  }

  private write(place: BalloonPlace | null): void {
    const style = this.element.style;
    style.visibility = place ? '' : 'hidden';
    this.outline()?.pointAt(this.slid);
    const written = this.written;
    if (
      !place ||
      (written && Object.entries(place).every(([key, value]) => written[key as keyof BalloonPlace] === value))
    ) {
      return;
    }
    this.written = place;
    style.left = place.speakerX;
    style.setProperty('--vn-speaker-x', place.speakerX);
    style.setProperty('--vn-balloon-foot', place.foot);
    style.setProperty('--vn-balloon-reach-side', place.side);
    style.setProperty('--vn-balloon-reach-above', place.above);
    style.setProperty('--vn-balloon-reach-below', place.below);
    style.setProperty('--vn-balloon-spread', place.spread);
    style.setProperty('--vn-room-left', place.roomLeft);
    style.setProperty('--vn-room-right', place.roomRight);
    style.setProperty('--vn-room-bottom', place.roomBottom);
    style.setProperty('--vn-room-top', place.roomTop);
  }
}
