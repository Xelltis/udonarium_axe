import { afterRenderEffect, DestroyRef, inject } from '@angular/core';
import { PiecePicturesService } from '@axe/application/tabletop/piece-pictures.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import type { PickPoint2 } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PagePaper } from '@axe/domain/tabletop/world/table-sprites';
import { markupOfElement, pictureOfMarkup, PictureRegion } from '@axe/infrastructure/image/element-picture';

/** A part of a piece the page lays out itself, for the canvas to draw the piece from a picture of. */
export interface PictureForCanvas {
  /** The piece the picture is of. */
  readonly identifier: () => string;
  /**
   * The part of the page to picture, once it is there. The pictures it shows are images, not
   * backgrounds: WebKit draws a large background image only once it has read it, after the picture
   * of the part has been taken.
   */
  readonly element: () => HTMLElement | undefined;
  /** Whether the canvas is to draw the piece from a picture now; while not, the canvas has none of it. */
  readonly pictured: () => boolean;
  /** Reads everything the part's look follows, so that it is pictured again whenever any of it changes. */
  readonly follows: () => void;
  /**
   * The region of the part to picture, in its own pixels, which is also where the picture lies off
   * the piece's own corner: for a part whose drawing overflows a box of no size. Its own box where
   * not given.
   */
  readonly region?: (element: HTMLElement) => PictureRegion | null;
  /**
   * Where the part is the piece, as polygons in the part's own pixels as the region is: a press on the
   * picture inside none of them passes through it. The whole picture where not given.
   */
  readonly pickAreas?: () => readonly (readonly PickPoint2[])[] | null;
  /**
   * What the part is painted with under what it shows, read off the part as the page has laid it out:
   * what the canvas draws the piece in seen from behind. None where not given.
   */
  readonly paper?: (element: HTMLElement) => PagePaper | null;
}

/**
 * Has the canvas draw a piece from a picture of a part of it the page lays out, taken once the page
 * has laid the part out, and again after the page lays it out anew for a change of what it looks
 * like or of the theme. Parts that look the same share one picture. The picture is taken back once
 * the piece is gone, or while it is not to be pictured. Must be called in an injection context.
 */
export function pictureForCanvas(part: PictureForCanvas): void {
  const pictures = inject(PiecePicturesService);
  const theme = inject(ThemeService);
  /** The latest picture asked for, which alone is handed over once it is taken. */
  let asked = 0;
  let handed: string | null = null;
  const takeBack = () => {
    asked++;
    if (handed) pictures.forget(handed);
    handed = null;
  };
  afterRenderEffect({
    read: () => {
      if (!part.pictured()) {
        takeBack();
        return;
      }
      const identifier = part.identifier();
      part.follows();
      theme.resolved();
      const element = part.element();
      if (!element) return;
      const region = part.region
        ? part.region(element)
        : { left: 0, top: 0, width: element.offsetWidth, height: element.offsetHeight };
      if (!region) return;
      const areas = part.pickAreas?.() ?? null;
      const paper = part.paper?.(element) ?? null;
      const ask = ++asked;
      const taking = markupOfElement(element, region).then((look) =>
        look ? pictures.pictureOfLook(look.markup, () => pictureOfMarkup(look)) : null
      );
      void pictures.whileTaking(taking).then((url) => {
        if (!url) return;
        if (ask !== asked) {
          pictures.letGo(url);
          return;
        }
        if (handed && handed !== identifier) pictures.forget(handed);
        handed = identifier;
        pictures.show(identifier, {
          url,
          widthPx: region.width,
          heightPx: region.height,
          offsetX: region.left,
          offsetY: region.top,
          ...(paper ? { paper } : {}),
          ...(areas
            ? { pickAreas: areas.map((area) => area.map(({ x, y }) => ({ x: x - region.left, y: y - region.top }))) }
            : {}),
        });
      });
    },
  });
  inject(DestroyRef).onDestroy(takeBack);
}
