import { rollTriggerAmount } from '@axe/domain/tabletop/trigger-event';

/** A formula written for ground, the names in braces filled in from a piece's sheet. */
export interface FilledTriggerFormula {
  /** The formula with every name in braces put as a number. */
  text: string;
  /** The names the sheet held no number under, each once, put as nought. */
  missing: string[];
}

/**
 * A formula written for ground, such as `2d6+{敏捷}`, with each name in braces put as the number the
 * piece's sheet holds under it, and as nought where it holds none. A sign meeting the sign of a number
 * below nought is folded into one, so `2d6+{敏捷}` with -1 reads `2d6-1`.
 */
export function fillTriggerFormula(formula: string, sheet: (name: string) => number | null): FilledTriggerFormula {
  const missing: string[] = [];
  const filled = formula.replace(/\{([^{}]+)\}/g, (_, raw: string) => {
    const name = raw.trim();
    const held = name.length > 0 ? sheet(name) : null;
    if (held !== null) return String(held);
    if (!missing.includes(name)) missing.push(name);
    return '0';
  });
  return { text: filled.replace(/\+\s*-/g, '-').replace(/-\s*-/g, '+'), missing };
}

/**
 * The number a roll has to reach, read from what was written for it once its names are filled in: a
 * number, or a sum of numbers. Null where nothing, or anything else, was written.
 */
export function readTriggerTarget(text: string): number | null {
  const written = text.trim();
  if (written.length < 1) return null;
  const plain = Number(written);
  if (Number.isFinite(plain)) return plain;
  return /^[\d\s+-]+$/.test(written) ? rollTriggerAmount(written) : null;
}

/**
 * Whether the roll ground asks for may be a line the dice bot rolls, such as `CC<={回避}`, rather
 * than words asking for one, such as 敏捷. A line the dice bot rolls is written with Latin letters or
 * numbers; words with neither are never one.
 */
export function mayBeTriggerBotRoll(check: string): boolean {
  return /[A-Za-z0-9]/.test(check);
}
