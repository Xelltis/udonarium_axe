import { withAlpha } from '@axe/core/util/hex-color';
import { type FormattedBlock, formattedBlocksOf } from '@axe/domain/data/formatted-text';
import type { ReplayBoardPiece } from '@axe/domain/replay/replay-board-view';
import {
  hexCellCenter,
  hexCircumradius,
  hexSpacing,
  hexStartAngle,
  isFlatTopGrid,
  traceHexPath,
} from '@axe/domain/tabletop/hex-geometry';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';
import type { PictureEffectPainter } from '@axe/infrastructure/replay/picture-effect-painter';
import { onScreen, type ReplayFrameCanvas, roundedRectPath } from '@axe/infrastructure/replay/replay-canvas';

/** What draws the effects on the figures' pictures, and the moment they are drawn at. */
export interface FigureEffects {
  readonly painter: PictureEffectPainter;
  readonly clockMs: number;
}

/**
 * A figure stands on its cells, its picture as wide as they are and rising from their foot, with the
 * effects laid on it moving, turning and growing it about that foot. Its shadow on the ground stays
 * where it stands, as the table's does. The whole of it is drawn as faint as `opacity` says, as one in
 * stealth is, and its picture's effects thin it no further than they may together with that.
 */
export function paintFigure(
  ctx: ReplayFrameCanvas,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  left: number,
  top: number,
  width: number,
  height: number,
  scale: number,
  opacity: number,
  effects: (FigureEffects & { readonly code: string }) | null
): void {
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, top + height * 0.92, width * 0.42, height * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (!picture || picture.width < 1) {
    ctx.globalAlpha *= opacity;
    ctx.fillStyle = 'rgba(122, 162, 255, 0.9)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    ctx.arc(0, 0, width * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return;
  }
  const drawnHeight = Math.min(width * 3, (width * picture.height) / picture.width);
  const drawnWidth = (drawnHeight * picture.width) / picture.height;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = onScreen(ctx, 12);
  ctx.shadowOffsetY = onScreen(ctx, 4);
  const rect = { x: -drawnWidth / 2, y: top + height - drawnHeight, width: drawnWidth, height: drawnHeight };
  if (effects && effects.code.length > 0) {
    effects.painter.paint(ctx, picture, rect, effects.code, effects.clockMs, {}, opacity);
  } else {
    ctx.globalAlpha *= opacity;
    ctx.drawImage(picture, rect.x, rect.y, rect.width, rect.height);
  }
  ctx.restore();
}

/**
 * A card lying on the table, round its middle: those under it in a stack showing at its edge and
 * their count in a badge at its corner, its picture with the words over it as the table writes them,
 * or its name on a plain face where it has no picture, all in a white rim.
 */
export function paintCard(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  left: number,
  top: number,
  width: number,
  height: number,
  grid: number
): void {
  const radius = width * 0.06;
  if (piece.count > 1) {
    for (let layer = Math.min(3, piece.count - 1); layer > 0; layer -= 1) {
      ctx.fillStyle = 'rgba(235, 235, 240, 0.9)';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.lineWidth = grid * 0.01;
      if (roundedRectPath(ctx, left + layer * grid * 0.04, top + layer * grid * 0.04, width, height, radius)) {
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = onScreen(ctx, grid * 0.2);
  ctx.shadowOffsetY = onScreen(ctx, grid * 0.05);
  ctx.fillStyle = picture ? '#ffffff' : '#2f3e6e';
  if (roundedRectPath(ctx, left, top, width, height, radius)) ctx.fill();
  else ctx.fillRect(left, top, width, height);
  ctx.restore();

  ctx.save();
  if (roundedRectPath(ctx, left, top, width, height, radius)) ctx.clip();
  if (picture) ctx.drawImage(picture, left, top, width, height);
  if (piece.words && piece.text.length > 0) paintCardWords(ctx, piece, piece.words, top, width, height);
  else if (!picture && piece.name.length > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${width * 0.16}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(piece.name, 0, 0, width * 0.9);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = grid * 0.03;
  if (roundedRectPath(ctx, left, top, width, height, radius)) ctx.stroke();

  if (piece.count > 1) {
    const badge = grid * 0.32;
    ctx.fillStyle = 'rgba(15, 18, 26, 0.9)';
    ctx.beginPath();
    ctx.arc(left + width - badge * 0.2, top + badge * 0.2, badge, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${badge * 1.05}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(piece.count), left + width - badge * 0.2, top + badge * 0.24);
  }
}

/** How far in from the edges of a card, in px on the table, its words are kept, as the table keeps them. */
const CARD_WORDS_PAD = 8;
/** How far apart the lines of a card's words are, against how tall they are written, as on the table. */
const CARD_LINE_HEIGHT = 1.65;

/**
 * The words over a card, as the table writes them: in the middle of the card, in its size and colour,
 * as typed or in the shape of their blocks where formatted, a line too long for the card squeezed in.
 */
function paintCardWords(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  look: NonNullable<ReplayBoardPiece['words']>,
  top: number,
  width: number,
  height: number
): void {
  const lines = piece.formatted
    ? formattedNoteLines(piece.text)
    : piece.text.split('\n').map((text) => ({ ...PLAIN_NOTE_LINE, text }));
  const pxOf = (cells: number) => (look.px * cells) / PLAIN_NOTE_LINE.size;
  const stepOf = (line: NoteLine) => pxOf(line.gapBefore) + pxOf(line.size) * CARD_LINE_HEIGHT;
  let y = top + height / 2 - lines.reduce((sum, line) => sum + stepOf(line), 0) / 2;
  ctx.fillStyle = look.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const line of lines) {
    y += pxOf(line.gapBefore);
    const size = pxOf(line.size);
    ctx.font = `${line.weight} ${size}px ${line.code ? 'monospace' : 'sans-serif'}`;
    ctx.fillText(line.text, 0, y + (size * CARD_LINE_HEIGHT) / 2, width - CARD_WORDS_PAD * 2);
    y += size * CARD_LINE_HEIGHT;
  }
}

/**
 * A die, round its middle: its picture where it shows one, or the face it shows written on a white
 * die; one whose face is hidden is dark, with a question mark on it.
 */
export function paintDie(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  left: number,
  top: number,
  width: number,
  height: number
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = onScreen(ctx, width * 0.15);
  ctx.shadowOffsetY = onScreen(ctx, width * 0.04);
  if (picture && !piece.isConcealed) {
    ctx.drawImage(picture, left, top, width, height);
    ctx.restore();
    return;
  }
  ctx.fillStyle = piece.isConcealed ? '#3a3f4b' : '#fbfbf7';
  if (roundedRectPath(ctx, left, top, width, height, width * 0.18)) ctx.fill();
  else ctx.fillRect(left, top, width, height);
  ctx.restore();
  ctx.fillStyle = piece.isConcealed ? '#ffffff' : '#1d2230';
  ctx.font = `800 ${height * 0.55}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(piece.isConcealed ? '?' : piece.text, 0, height * 0.03, width * 0.9);
}

/** A coin, round its middle: a disc of gold with its picture laid within it. */
export function paintCoin(
  ctx: ReplayFrameCanvas,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  left: number,
  top: number,
  width: number,
  height: number
): void {
  const radius = Math.min(width, height) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = onScreen(ctx, radius * 0.3);
  ctx.fillStyle = '#d9b44a';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (!picture) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(picture, left, top, width, height);
  ctx.restore();
}

/** A light standing on the table: its picture over a glow of its colour, or a small flame where it has no picture. */
export function paintLight(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  grid: number
): void {
  const size = grid * piece.size;
  if (!piece.isConcealed) {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.9);
    glow.addColorStop(0, withAlpha(piece.color || '#ffcc66', 0.55));
    glow.addColorStop(1, withAlpha(piece.color || '#ffcc66', 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-size, -size, size * 2, size * 2);
  }
  if (picture && picture.width > 0) {
    const drawn = Math.min(size / picture.width, size / picture.height);
    ctx.drawImage(
      picture,
      (-picture.width * drawn) / 2,
      (-picture.height * drawn) / 2,
      picture.width * drawn,
      picture.height * drawn
    );
    return;
  }
  ctx.fillStyle = piece.color || '#ffcc66';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A mask filled with its colour, with the cells scratched open left clear. On a hex table the mask is
 * made of hex cells, as the table shapes it, and the open ones are hexes too.
 */
export function paintMask(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  picture: (CanvasImageSource & { width: number; height: number }) | null,
  left: number,
  top: number,
  width: number,
  height: number,
  grid: number,
  gridType: number
): void {
  ctx.save();
  ctx.beginPath();
  const hex = computeHexMaskGeometry(piece.width, piece.height, grid, gridType);
  if (hex) {
    const isFlatTop = isFlatTopGrid(gridType);
    const radius = hexCircumradius(grid) + 0.5;
    const { colSpacing, rowSpacing } = hexSpacing(grid, isFlatTop);
    const start = hexStartAngle(isFlatTop);
    const open = new Set(piece.openCells);
    for (let column = 0; column < piece.width; column += 1) {
      for (let row = 0; row < piece.height; row += 1) {
        if (open.has(`${column}:${row}`)) continue;
        const centre = hexCellCenter(column, row, colSpacing, rowSpacing, isFlatTop);
        traceHexPath(ctx, left + centre.x + hex.offsetX, top + centre.y + hex.offsetY, radius, start);
      }
    }
    ctx.clip();
  } else {
    ctx.rect(left, top, width, height);
    for (const cell of piece.openCells) {
      const [column, row] = cell.split(':').map(Number);
      ctx.rect(left + column * grid, top + row * grid, grid, grid);
    }
    ctx.clip('evenodd');
  }
  ctx.fillStyle = piece.color;
  ctx.fillRect(left, top, hex?.pixelW ?? width, hex?.pixelH ?? height);
  if (picture) ctx.drawImage(picture, left, top, hex?.pixelW ?? width, hex?.pixelH ?? height);
  ctx.restore();
}

/**
 * A note, round its middle: a sheet of paper with its title over its text, as typed or in the shape
 * of its blocks where formatted, the lines that do not fit on the sheet left off.
 */
export function paintNote(
  ctx: ReplayFrameCanvas,
  piece: ReplayBoardPiece,
  left: number,
  top: number,
  width: number,
  height: number,
  grid: number
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
  ctx.shadowBlur = onScreen(ctx, grid * 0.2);
  ctx.shadowOffsetY = onScreen(ctx, grid * 0.05);
  ctx.fillStyle = '#fbf3d5';
  ctx.fillRect(left, top, width, height);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  const pad = grid * 0.12;
  ctx.fillStyle = '#2b2620';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 ${grid * 0.3}px sans-serif`;
  ctx.fillText(piece.title, left + pad, top + pad, width - pad * 2);
  const lines = piece.formatted
    ? formattedNoteLines(piece.text)
    : piece.text.split('\n').map((text) => ({ ...PLAIN_NOTE_LINE, text }));
  let y = top + pad + grid * 0.42;
  for (const line of lines) {
    y += line.gapBefore * grid;
    if (y > top + height) break;
    const indent = line.indent * grid;
    if (line.quoted) {
      ctx.fillStyle = 'rgba(43, 38, 32, 0.45)';
      ctx.fillRect(left + pad, y, grid * 0.04, line.size * grid * 1.2);
      ctx.fillStyle = '#2b2620';
    }
    ctx.font = `${line.weight} ${line.size * grid}px ${line.code ? 'monospace' : 'sans-serif'}`;
    ctx.fillText(line.text, left + pad + indent, y, width - pad * 2 - indent);
    y += grid * LINE_STEP * (line.size / PLAIN_NOTE_LINE.size);
  }
  ctx.restore();
}

/** A line of a note's text as the board writes it, its sizes in cells. */
interface NoteLine {
  readonly text: string;
  readonly size: number;
  readonly weight: 400 | 700;
  readonly indent: number;
  readonly quoted: boolean;
  readonly code: boolean;
  /** How much room is left above the line, beyond the line before. */
  readonly gapBefore: number;
}

const PLAIN_NOTE_LINE: NoteLine = {
  text: '',
  size: 0.22,
  weight: 400,
  indent: 0,
  quoted: false,
  code: false,
  gapBefore: 0,
};
const HEADING_SIZES = { 1: 0.3, 2: 0.27, 3: 0.24 } as const;
/** How far apart, in cells, the lines of a note's text in its plain size are written. */
const LINE_STEP = 0.3;

/** How much room, in cells, is left between the blocks of a note drawn with formatting. */
const BLOCK_GAP = 0.08;

/**
 * The lines a note drawn with formatting is written in on the board: the shape of each block from the
 * same reading the table draws it with, a heading larger and heavier, a list's items behind a bullet
 * or their numbers, a quote behind a bar, code in an even-width face. The words within a line are
 * written as they were typed, their decorations and ruby with them, as a note drawn as typed is.
 */
function formattedNoteLines(text: string): NoteLine[] {
  return formattedBlocksOf(text).flatMap((block, index) =>
    linesOfBlock(block).map((line, at) => (index > 0 && at === 0 ? { ...line, gapBefore: BLOCK_GAP } : line))
  );
}

function linesOfBlock(block: FormattedBlock): NoteLine[] {
  switch (block.kind) {
    case 'heading':
      return [{ ...PLAIN_NOTE_LINE, text: block.text, size: HEADING_SIZES[block.level], weight: 700 }];
    case 'paragraph':
      return block.lines.map((line) => ({ ...PLAIN_NOTE_LINE, text: line }));
    case 'bullets':
      return block.items.map((item) => ({ ...PLAIN_NOTE_LINE, text: `• ${item}`, indent: 0.08 }));
    case 'numbers':
      return block.items.map((item, at) => ({
        ...PLAIN_NOTE_LINE,
        text: `${block.start + at}. ${item}`,
        indent: 0.08,
      }));
    case 'quote':
      return block.lines.map((line) => ({ ...PLAIN_NOTE_LINE, text: line, indent: 0.14, quoted: true }));
    case 'code':
      return block.text.split('\n').map((line) => ({ ...PLAIN_NOTE_LINE, text: line, size: 0.2, code: true }));
  }
}
