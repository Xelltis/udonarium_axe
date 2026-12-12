import type { MinigameStampKind } from '@axe/infrastructure/minigame-3d/minigame-lighting';

/** The type the stamp and what is written on the cloth are drawn in: a heavy Mincho where the system has one. */
const STAMP_FONT = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", "Noto Serif CJK JP", serif';
/** The type the tags over the stacks are drawn in. */
const TAG_FONT = '"Hiragino Sans", "Yu Gothic UI", "Meiryo", "Noto Sans JP", "Noto Sans CJK JP", sans-serif';

/** A canvas of a size, drawn on by `draw`, or null where the page can make none. */
export function drawnCanvas(
  width: number,
  height: number,
  draw: (g: CanvasRenderingContext2D) => void
): HTMLCanvasElement | null {
  const canvas = globalThis.document?.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return null;
  canvas.width = width;
  canvas.height = height;
  draw(g);
  return canvas;
}

/** Sets a font no larger than `size` and small enough for `text` to fit in `width`. */
function fitFont(
  g: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  family: string,
  width: number
): void {
  g.font = `${weight} ${size}px ${family}`;
  const measured = g.measureText(text).width;
  if (measured > width) g.font = `${weight} ${Math.floor((size * width) / measured)}px ${family}`;
}

/** A small random of its own for what is drawn, so the same thing is drawn alike every time. */
function seeded(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * The stamp over a throw shown, 512 square: the glyph in a ring, brushed in ink with the bristles' dry
 * edges, struck in metal with a bevel, or bent of glowing tube, as the look has it.
 */
export function stampPicture(glyph: string, kind: MinigameStampKind, ink: string): HTMLCanvasElement | null {
  return drawnCanvas(512, 512, (g) => {
    const random = seeded(glyph.charCodeAt(0));
    g.translate(256, 256);
    g.rotate(-0.12);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (kind === 'light') {
      g.shadowColor = ink;
      for (const [blur, width, colour] of [
        [36, 18, ink],
        [18, 12, ink],
        [6, 5, '#ffffff'],
      ] as const) {
        g.shadowBlur = blur;
        g.strokeStyle = colour;
        g.lineWidth = width;
        g.beginPath();
        g.arc(0, 0, 206, 0, Math.PI * 2);
        g.stroke();
        fitFont(g, glyph, 900, 280, STAMP_FONT, 300);
        g.lineJoin = 'round';
        g.lineWidth = width * 1.2;
        g.strokeText(glyph, 0, 12);
      }
      return;
    }
    if (kind === 'struck') {
      const metal = g.createLinearGradient(-200, -200, 200, 200);
      metal.addColorStop(0, '#fff3c4');
      metal.addColorStop(0.45, ink);
      metal.addColorStop(1, '#6b4a14');
      g.fillStyle = metal;
      g.beginPath();
      g.arc(0, 0, 216, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(60,40,10,0.7)';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(0, 0, 186, 0, Math.PI * 2);
      g.stroke();
      fitFont(g, glyph, 900, 290, STAMP_FONT, 300);
      g.lineJoin = 'round';
      g.lineWidth = 12;
      g.fillStyle = 'rgba(60,38,8,0.85)';
      g.strokeStyle = 'rgba(60,38,8,0.85)';
      g.strokeText(glyph, 4, 18);
      g.fillText(glyph, 4, 18);
      g.fillStyle = '#fff6d8';
      g.strokeStyle = '#fff6d8';
      g.strokeText(glyph, 0, 12);
      g.fillText(glyph, 0, 12);
      return;
    }
    g.strokeStyle = ink;
    g.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      g.globalAlpha = 0.85 - k * 0.15;
      g.lineWidth = 26 - k * 6;
      g.beginPath();
      g.arc(0, 0, 204 - k * 3, -1.25 + k * 0.06, Math.PI * 1.74 - k * 0.04);
      g.stroke();
    }
    g.globalAlpha = 1;
    fitFont(g, glyph, 900, 300, STAMP_FONT, 310);
    g.fillStyle = ink;
    g.lineJoin = 'round';
    g.lineWidth = 18;
    g.strokeText(glyph, 0, 14);
    g.fillText(glyph, 0, 14);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) {
      const a = random() * Math.PI * 2;
      const r = 120 + random() * 110;
      g.globalAlpha = 0.25 + random() * 0.5;
      g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1 + random() * 3, 1 + random() * 3);
    }
  });
}

/** The ink, or light, the stamp throws as it lands: drops and streaks out from the middle. */
export function splashPicture(colour: string, seed: number): HTMLCanvasElement | null {
  return drawnCanvas(512, 512, (g) => {
    const random = seeded(seed);
    g.translate(256, 256);
    g.fillStyle = colour;
    for (let i = 0; i < 26; i++) {
      const a = random() * Math.PI * 2;
      const r = 150 + random() * 90;
      const size = 6 + random() * 18;
      g.globalAlpha = 0.6 + random() * 0.4;
      g.beginPath();
      g.ellipse(Math.cos(a) * r, Math.sin(a) * r, size * 1.6, size, a, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 14; i++) {
      const a = random() * Math.PI * 2;
      g.globalAlpha = 0.5;
      g.lineWidth = 4 + random() * 6;
      g.strokeStyle = colour;
      g.beginPath();
      g.moveTo(Math.cos(a) * 120, Math.sin(a) * 120);
      g.lineTo(Math.cos(a) * (200 + random() * 50), Math.sin(a) * (200 + random() * 50));
      g.stroke();
    }
  });
}

/** The throw called out under the stamp, as 四・六の丁, on a band. */
export function callPicture(call: string, kind: MinigameStampKind, ink: string): HTMLCanvasElement | null {
  return drawnCanvas(640, 140, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    fitFont(g, call, 800, 64, STAMP_FONT, 440);
    g.fillStyle = 'rgba(8,6,4,0.72)';
    g.beginPath();
    g.roundRect(70, 22, 500, 96, 48);
    g.fill();
    if (kind === 'light') {
      g.shadowColor = ink;
      g.shadowBlur = 16;
    }
    g.fillStyle = kind === 'brush' ? '#f6eedc' : ink;
    g.fillText(call, 320, 74);
  });
}

/** One side's name written faintly on its half of the cloth. */
export function sideNamePicture(name: string, colour: string): HTMLCanvasElement | null {
  return drawnCanvas(512, 400, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    fitFont(g, name, 900, 300, STAMP_FONT, 470);
    g.fillStyle = colour;
    g.fillText(name, 256, 210);
  });
}

/** How a tag over a stack reads it: before the throw, won, lost, voided, or laid out but not yet bet. */
export type TagTone = 'plain' | 'won' | 'lost' | 'void' | 'draft';

/** The tag over a bet's stack: who put it down and how much, and once shown what it came to. */
export function tagPicture(
  label: string,
  change: string | null,
  tone: TagTone,
  mine: boolean
): HTMLCanvasElement | null {
  return drawnCanvas(640, 150, (g) => {
    g.font = `700 50px ${TAG_FONT}`;
    const labelWidth = g.measureText(label).width;
    g.font = `800 54px ${TAG_FONT}`;
    const changeWidth = change ? g.measureText(change).width + 24 : 0;
    const width = Math.min(620, labelWidth + changeWidth + 72);
    const x0 = (640 - width) / 2;
    g.fillStyle = 'rgba(13,17,23,0.86)';
    g.strokeStyle =
      tone === 'won'
        ? 'rgba(63,185,80,0.95)'
        : tone === 'lost'
          ? 'rgba(248,81,73,0.95)'
          : mine
            ? 'rgba(240,213,138,0.95)'
            : 'rgba(139,148,158,0.6)';
    g.lineWidth = 5;
    if (tone === 'draft') g.setLineDash([16, 10]);
    g.beginPath();
    g.roundRect(x0, 24, width, 102, 51);
    g.fill();
    g.stroke();
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.font = `700 50px ${TAG_FONT}`;
    g.fillStyle = tone === 'void' ? '#8b949e' : tone === 'draft' ? '#f0d58a' : '#e6edf3';
    g.fillText(label, x0 + 36, 76, width - changeWidth - 60);
    if (change) {
      g.font = `800 54px ${TAG_FONT}`;
      g.fillStyle = tone === 'won' ? '#3fb950' : tone === 'lost' ? '#f85149' : '#f0d58a';
      g.fillText(change, x0 + width - 36 - changeWidth + 24, 76);
    }
  });
}

/** Lines rushing in from the edges of the view to the middle, as at a blow, the middle left clear. */
export function rushPicture(colour: string): HTMLCanvasElement | null {
  return drawnCanvas(1024, 600, (g) => {
    const random = seeded(7);
    g.translate(512, 300);
    g.fillStyle = colour;
    for (let i = 0; i < 90; i++) {
      const a = random() * Math.PI * 2;
      const inner = 240 + random() * 120;
      const spread = 0.006 + random() * 0.012;
      g.globalAlpha = 0.25 + random() * 0.45;
      g.beginPath();
      g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner * 0.6);
      g.lineTo(Math.cos(a - spread) * 900, Math.sin(a - spread) * 900);
      g.lineTo(Math.cos(a + spread) * 900, Math.sin(a + spread) * 900);
      g.closePath();
      g.fill();
    }
  });
}

/** A soft round puff, brightest in the middle, for the dust the cup throws up and the ring it sends out. */
export function puffPicture(colour: string): HTMLCanvasElement | null {
  return drawnCanvas(128, 128, (g) => {
    const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, colour);
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
  });
}

/** A ring thinning to nothing at both edges, the shock the cup sends out along the cloth. */
export function ringPicture(colour: string): HTMLCanvasElement | null {
  return drawnCanvas(256, 256, (g) => {
    const fade = g.createRadialGradient(128, 128, 70, 128, 128, 128);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.7, colour);
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 256, 256);
  });
}
