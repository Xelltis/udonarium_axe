import type { MinigameLook } from '@axe/domain/minigame/minigame-look';
import { SICBO_RATES, SICBO_TOTAL_RATES, type SicboSpot } from '@axe/domain/sicbo/sicbo-rules';
import { drawnCanvas } from '@axe/infrastructure/minigame-3d/minigame-pictures';
import { LAYOUT_HEIGHT, LAYOUT_WIDTH, SICBO_CELLS, type SicboCell } from '@axe/infrastructure/sicbo-3d/sicbo-layout';
import type { SicboLayoutWords } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';

/** How a look's layout is drawn: the cloth, its lines and words, the dice drawn on it, and how a won spot is lit. */
export interface SicboLayoutLook {
  readonly cloth: string;
  /** The specks of the cloth's weave or grain. */
  readonly grain: string;
  readonly line: string;
  readonly lineWidth: number;
  readonly text: string;
  /** The words that stand out: big, small, any triple. */
  readonly accent: string;
  /** The rates and notes. */
  readonly sub: string;
  readonly die: string;
  readonly pip: string;
  /** The pips of one and four. */
  readonly ace: string;
  readonly serif: boolean;
  /** Whether its lines and words glow as tubes of light do. */
  readonly neon: boolean;
  /** Whether its lines are chalked. */
  readonly chalk: boolean;
  /** How strongly the drawn layout gives off its own light, as tubes of light do: 0 where it does not. */
  readonly shine: number;
  /** The light a won spot is lit with; where `ink` is given, the spot is painted in it instead, as on a pale cloth. */
  readonly glow: string;
  readonly ink: string | null;
}

/** How each look's layout is drawn. */
export const SICBO_LAYOUT_LOOKS: Readonly<Record<MinigameLook, SicboLayoutLook>> = {
  wa: {
    cloth: '#efe6d2',
    grain: 'rgba(120,90,50,0.06)',
    line: '#2a1d16',
    lineWidth: 5,
    text: '#1d140e',
    accent: '#b3201a',
    sub: '#5a4636',
    die: '#fbf7ee',
    pip: '#1d140e',
    ace: '#c8231a',
    serif: true,
    neon: false,
    chalk: false,
    shine: 0,
    glow: '#ff6a3c',
    ink: '#c8231a',
  },
  tavern: {
    cloth: '#3b2a1b',
    grain: 'rgba(0,0,0,0.12)',
    line: '#e9d8b4',
    lineWidth: 4,
    text: '#f4e8cc',
    accent: '#e0a84a',
    sub: '#c9b48e',
    die: '#efe3c6',
    pip: '#2a1a0c',
    ace: '#9e2a1a',
    serif: true,
    neon: false,
    chalk: true,
    shine: 0,
    glow: '#ffb347',
    ink: null,
  },
  casino: {
    cloth: '#0e5638',
    grain: 'rgba(0,0,0,0.08)',
    line: '#e2bf68',
    lineWidth: 4,
    text: '#f6e7c1',
    accent: '#f2d27a',
    sub: '#cfe6d6',
    die: '#f7f3ea',
    pip: '#141414',
    ace: '#c8102e',
    serif: true,
    neon: false,
    chalk: false,
    shine: 0,
    glow: '#ffd76a',
    ink: null,
  },
  neon: {
    cloth: '#0a0912',
    grain: 'rgba(255,255,255,0.02)',
    line: '#29e6ff',
    lineWidth: 4,
    text: '#e6f7ff',
    accent: '#ff3fb4',
    sub: '#8fb6ff',
    die: '#121022',
    pip: '#29e6ff',
    ace: '#ff3fb4',
    serif: false,
    neon: true,
    chalk: false,
    shine: 0.55,
    glow: '#3ff0ff',
    ink: null,
  },
  court: {
    cloth: '#5a1222',
    grain: 'rgba(0,0,0,0.10)',
    line: '#e6cf8a',
    lineWidth: 4,
    text: '#f7ecd0',
    accent: '#f0d27a',
    sub: '#e9c9b0',
    die: '#fbf6ea',
    pip: '#2a1a12',
    ace: '#8a1020',
    serif: true,
    neon: false,
    chalk: false,
    shine: 0,
    glow: '#fff0b0',
    ink: null,
  },
  pirate: {
    cloth: '#cdb68a',
    grain: 'rgba(90,60,20,0.10)',
    line: '#3b2414',
    lineWidth: 5,
    text: '#2b1a0c',
    accent: '#8a1c12',
    sub: '#5c4024',
    die: '#efe3c6',
    pip: '#2b1a0c',
    ace: '#8a1c12',
    serif: true,
    neon: false,
    chalk: false,
    shine: 0,
    glow: '#ffcf6a',
    ink: '#8a1c12',
  },
  starship: {
    cloth: '#0c1724',
    grain: 'rgba(127,212,255,0.03)',
    line: '#7fd4ff',
    lineWidth: 3,
    text: '#dff3ff',
    accent: '#ffb547',
    sub: '#8fb2cc',
    die: '#e8f2fa',
    pip: '#0c1724',
    ace: '#ff7a2f',
    serif: false,
    neon: true,
    chalk: false,
    shine: 0.12,
    glow: '#8fe3ff',
    ink: null,
  },
  festival: {
    cloth: '#1d306a',
    grain: 'rgba(255,255,255,0.04)',
    line: '#f5ead8',
    lineWidth: 5,
    text: '#fff7ea',
    accent: '#ff5a4d',
    sub: '#d6ddff',
    die: '#fffaf0',
    pip: '#1d306a',
    ace: '#e0302a',
    serif: true,
    neon: false,
    chalk: false,
    shine: 0,
    glow: '#ffd36b',
    ink: null,
  },
};

const SERIF = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", "Noto Serif CJK JP", serif';
const SANS = '"Hiragino Sans", "Yu Gothic UI", "Meiryo", "Noto Sans JP", "Noto Sans CJK JP", sans-serif';

/** Where the pips of each face lie, as shares of the face across and down. */
const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.25, 0.25],
    [0.5, 0.5],
    [0.75, 0.75],
  ],
  4: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.28, 0.24],
    [0.72, 0.24],
    [0.28, 0.5],
    [0.72, 0.5],
    [0.28, 0.76],
    [0.72, 0.76],
  ],
};

/** A die's face drawn on the cloth, `size` across about a middle. */
function face(
  g: CanvasRenderingContext2D,
  look: SicboLayoutLook,
  value: number,
  cx: number,
  cy: number,
  size: number
): void {
  g.save();
  g.fillStyle = look.die;
  g.strokeStyle = look.neon ? look.line : 'rgba(0,0,0,0.35)';
  g.lineWidth = Math.max(1.5, size * 0.04);
  if (look.neon) {
    g.shadowColor = look.line;
    g.shadowBlur = size * 0.2;
  }
  g.beginPath();
  g.roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.16);
  g.fill();
  g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = value === 1 || value === 4 ? look.ace : look.pip;
  const radius = value === 1 ? size * 0.14 : size * 0.085;
  for (const [u, v] of PIPS[value] ?? []) {
    g.beginPath();
    g.arc(cx - size / 2 + u * size, cy - size / 2 + v * size, radius, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** Words written about a middle, no wider than `width`. */
function write(
  g: CanvasRenderingContext2D,
  look: SicboLayoutLook,
  text: string,
  cx: number,
  cy: number,
  size: number,
  width: number,
  colour = look.text,
  weight = 800
): void {
  g.save();
  const family = look.serif ? SERIF : SANS;
  g.font = `${weight} ${size}px ${family}`;
  const measured = g.measureText(text).width;
  if (measured > width) g.font = `${weight} ${Math.floor((size * width) / measured)}px ${family}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = colour;
  if (look.neon) {
    g.shadowColor = colour;
    g.shadowBlur = size * 0.25;
  }
  g.fillText(text, cx, cy);
  g.restore();
}

/** A spot's box, its edge drawn in the look's line over a faint fill. */
function box(g: CanvasRenderingContext2D, look: SicboLayoutLook, cell: SicboCell): void {
  g.save();
  g.fillStyle = look.neon ? 'rgba(41,230,255,0.04)' : 'rgba(0,0,0,0.035)';
  g.fillRect(cell.x, cell.y, cell.w, cell.h);
  g.strokeStyle = look.line;
  g.lineWidth = look.lineWidth;
  g.globalAlpha = look.chalk ? 0.85 : 1;
  if (look.neon) {
    g.shadowColor = look.line;
    g.shadowBlur = 14;
  }
  const inset = look.lineWidth / 2;
  g.beginPath();
  g.roundRect(cell.x + inset, cell.y + inset, cell.w - look.lineWidth, cell.h - look.lineWidth, 10);
  g.stroke();
  g.restore();
}

/** A rate as the layout reads it. */
function rate(to: number): string {
  return `1:${to}`;
}

/** Draws one spot's box and what it shows. */
function drawCell(g: CanvasRenderingContext2D, look: SicboLayoutLook, cell: SicboCell, words: SicboLayoutWords): void {
  box(g, look, cell);
  const cx = cell.x + cell.w / 2;
  const cy = cell.y + cell.h / 2;
  const room = cell.w - 24;
  switch (cell.kind) {
    case 'small':
    case 'big': {
      const big = cell.kind === 'big';
      write(g, look, big ? words.big : words.small, cx, cy - 40, 170, room, look.accent, 900);
      write(g, look, big ? words.bigRange : words.smallRange, cx, cy + 72, 44, room, look.text, 700);
      write(g, look, rate(SICBO_RATES.evenMoney), cx, cy + 116, 34, room, look.sub, 700);
      write(g, look, words.loseOnTriple, cx, cy + 148, 22, room, look.sub, 500);
      return;
    }
    case 'odd':
    case 'even':
      write(g, look, cell.kind === 'odd' ? words.odd : words.even, cx, cy - 20, 120, room, look.text, 900);
      write(g, look, rate(SICBO_RATES.evenMoney), cx, cy + 92, 32, room, look.sub, 700);
      return;
    case 'double':
      face(g, look, cell.face ?? 1, cx, cy - 78, 70);
      face(g, look, cell.face ?? 1, cx, cy + 4, 70);
      write(g, look, rate(SICBO_RATES.double), cx, cy + 112, 28, room, look.sub, 700);
      return;
    case 'triple': {
      const size = Math.min(40, cell.h * 0.42);
      for (let k = -1; k <= 1; k++) face(g, look, cell.face ?? 1, cx + k * (size + 8), cy - 10, size);
      write(g, look, rate(SICBO_RATES.triple), cx, cy + cell.h * 0.33, 20, room, look.sub, 700);
      return;
    }
    case 'anyTriple': {
      write(g, look, words.anyTriple, cx, cell.y + 48, 50, room, look.accent, 900);
      const size = 22;
      for (let n = 1; n <= 6; n++) {
        const tx = cx + ((n - 1) % 2 === 0 ? -62 : 62);
        const ty = cell.y + 110 + Math.floor((n - 1) / 2) * 54;
        for (let k = -1; k <= 1; k++) face(g, look, n, tx + k * (size + 4), ty, size);
      }
      write(g, look, rate(SICBO_RATES.anyTriple), cx, cell.y + cell.h - 30, 32, room, look.sub, 700);
      return;
    }
    case 'total': {
      const total = cell.total ?? 4;
      write(g, look, String(total), cx, cy - 22, 82, room, look.text, 900);
      write(
        g,
        look,
        rate(SICBO_TOTAL_RATES[total as keyof typeof SICBO_TOTAL_RATES]),
        cx,
        cy + 50,
        28,
        room,
        look.sub,
        700
      );
      return;
    }
    case 'combo': {
      const [a, b] = cell.pair ?? [1, 2];
      face(g, look, a, cx, cy - 38, 54);
      face(g, look, b, cx, cy + 22, 54);
      write(g, look, rate(SICBO_RATES.combo), cx, cy + 66, 22, room, look.sub, 700);
      return;
    }
    case 'single':
      face(g, look, cell.face ?? 1, cx - 70, cy, 100);
      write(g, look, words.singleRate, cx + 70, cy, 30, cell.w / 2 - 20, look.sub, 700);
      return;
  }
}

/** A small random of its own, for the cloth's specks to fall alike every time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** The whole layout as a look draws it, its words in the reader's language. */
export function layoutPicture(lookName: MinigameLook, words: SicboLayoutWords): HTMLCanvasElement | null {
  const look = SICBO_LAYOUT_LOOKS[lookName];
  return drawnCanvas(LAYOUT_WIDTH, LAYOUT_HEIGHT, (g) => {
    g.fillStyle = look.cloth;
    g.fillRect(0, 0, LAYOUT_WIDTH, LAYOUT_HEIGHT);
    const random = seeded(7);
    g.fillStyle = look.grain;
    for (let i = 0; i < 9000; i++) {
      g.fillRect(random() * LAYOUT_WIDTH, random() * LAYOUT_HEIGHT, 1 + random() * 3, 1 + random() * 3);
    }
    for (const cell of SICBO_CELLS) drawCell(g, look, cell, words);
  });
}

/**
 * The light laid over the spots a throw won, see-through elsewhere: each filled and edged in the look's
 * glow, or painted in its ink on a pale cloth, where light would not show.
 */
export function wonPicture(lookName: MinigameLook, spots: readonly SicboSpot[]): HTMLCanvasElement | null {
  const look = SICBO_LAYOUT_LOOKS[lookName];
  const won = new Set(spots);
  return drawnCanvas(LAYOUT_WIDTH, LAYOUT_HEIGHT, (g) => {
    for (const cell of SICBO_CELLS) {
      if (!won.has(cell.spot)) continue;
      g.save();
      g.fillStyle = look.ink ?? look.glow;
      g.globalAlpha = look.ink ? 0.22 : 0.42;
      g.beginPath();
      g.roundRect(cell.x, cell.y, cell.w, cell.h, 10);
      g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = look.ink ?? '#ffffff';
      g.lineWidth = look.ink ? 12 : 10;
      if (!look.ink) {
        g.shadowColor = look.glow;
        g.shadowBlur = 30;
      }
      g.stroke();
      g.restore();
    }
  });
}
