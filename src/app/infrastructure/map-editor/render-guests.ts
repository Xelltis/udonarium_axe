/** Something of the table shown over the map without being part of it, in cells: a piece, or a look laid over the ground. */
export type MapGuest =
  | {
      readonly kind: 'piece';
      /** Its top left corner. */
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly depth: number;
      readonly name: string;
      readonly url: string;
    }
  | {
      readonly kind: 'patch';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly depth: number;
      readonly colour: string;
    };

/** A lamp over the map: its middle, and how far it lights the ground brightly and dimly, in cells. */
export interface MapLamp {
  readonly x: number;
  readonly y: number;
  readonly bright: number;
  readonly dim: number;
}

const PIECE_ALPHA = 0.6;
const PATCH_ALPHA = 0.22;
const RING = '#e8ecf2';
const NO_PICTURE = '#5b6473';
/** How much of a lamp's light is left at the end of its bright reach, from 0 to 1. */
const DIM_LIGHT = 0.5;

/** Draws the looks laid over the ground of the table, for what stands on it to be drawn over them. */
export function renderPatches(ctx: CanvasRenderingContext2D, guests: readonly MapGuest[], cellPx: number): void {
  ctx.save();
  ctx.globalAlpha *= PATCH_ALPHA;
  for (const guest of guests) {
    if (guest.kind !== 'patch') continue;
    ctx.fillStyle = guest.colour;
    ctx.fillRect(guest.x * cellPx, guest.y * cellPx, guest.width * cellPx, guest.depth * cellPx);
  }
  ctx.restore();
}

/** Draws the pieces of the table, faint, each a round token of its picture as large as the piece. */
export function renderPieces(
  ctx: CanvasRenderingContext2D,
  guests: readonly MapGuest[],
  cellPx: number,
  pictureOf: (url: string) => HTMLImageElement | null
): void {
  for (const guest of guests) {
    if (guest.kind !== 'piece') continue;
    const half = (Math.min(guest.width, guest.depth) * cellPx) / 2;
    const cx = guest.x * cellPx + (guest.width * cellPx) / 2;
    const cy = guest.y * cellPx + (guest.depth * cellPx) / 2;
    const picture = guest.url ? pictureOf(guest.url) : null;
    ctx.save();
    ctx.globalAlpha *= PIECE_ALPHA;
    ctx.beginPath();
    ctx.arc(cx, cy, half * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = NO_PICTURE;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (picture) {
      // A piece is pictured standing, so its token shows the top of the picture, where its face is.
      const across = half * 2;
      const down = (across * (picture.naturalHeight || picture.height)) / (picture.naturalWidth || picture.width || 1);
      ctx.drawImage(picture, cx - half, cy - half, across, down);
    } else {
      ctx.fillStyle = RING;
      ctx.font = `${Math.max(8, Math.round(half * 0.8))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(guest.name.slice(0, 2), cx, cy, half * 1.7);
    }
    ctx.restore();
    ctx.strokeStyle = RING;
    ctx.lineWidth = Math.max(1, cellPx / 32);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draws the darkness of a table on a canvas as large as the board, with the light of the lamps carved out of it.
 * Each lights the ground all round it as far as it reaches; what walls would keep from it is lit all the same.
 */
export function renderDarkness(
  ctx: CanvasRenderingContext2D,
  size: { readonly width: number; readonly height: number },
  lamps: readonly MapLamp[],
  cellPx: number,
  darkness: number
): void {
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${darkness})`;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.globalCompositeOperation = 'destination-out';
  for (const { x, y, bright, dim } of lamps) {
    const reach = Math.max(bright, dim) * cellPx;
    if (reach <= 0) continue;
    const [cx, cy] = [x * cellPx, y * cellPx];
    const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
    const edge = Math.min(0.98, (bright * cellPx) / reach);
    light.addColorStop(0, 'rgba(0, 0, 0, 1)');
    light.addColorStop(edge, `rgba(0, 0, 0, ${dim > bright ? DIM_LIGHT + 0.3 : 0.9})`);
    light.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(cx, cy, reach, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
