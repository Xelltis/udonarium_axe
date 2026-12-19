import type { SwitchTargetRef } from '@axe/domain/tabletop/board-switch/switch-definition';
import { MAX_CELL_INDEX } from '@axe/domain/tabletop/cell-number';

/** Whether a stored value is a record of its own, as opposed to a list, nothing or a plain value. */
export function isSwitchRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Stored text, or nothing where something else was stored. */
export function readSwitchText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Whether a stored answer means yes.
 *
 * A hand-written file or an older peer can hand back text where a boolean was written, so the
 * written forms of no are read as no rather than as a word that happens to have letters in it.
 */
export function readSwitchFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return false;
  const held = value.trim().toLowerCase();
  return held.length > 0 && held !== '0' && held !== 'false';
}

/** Whatever a record holds besides the keys this version reads, kept to be handed on unchanged. */
export function switchLeftOver(record: Record<string, unknown>, known: readonly string[]): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) if (!known.includes(key)) extra[key] = value;
  return extra;
}

/** Something named the way a switch names what it works on, read from what was stored. */
export function readSwitchTarget(value: unknown): SwitchTargetRef {
  if (!isSwitchRecord(value)) return { identifier: '', name: '' };
  return { identifier: readSwitchText(value['identifier']), name: readSwitchText(value['name']) };
}

/** Whether a reference names anything, by where it was chosen or by what it is called. */
export function namesSwitchTarget(ref: SwitchTargetRef): boolean {
  return ref.identifier.length > 0 || ref.name.trim().length > 0;
}

/** One of a list of words, read from what was stored, or the first of them where it is none of them. */
export function readSwitchWord<T extends string>(value: unknown, words: readonly T[]): T {
  return typeof value === 'string' && (words as readonly string[]).includes(value) ? (value as T) : words[0];
}

/** A whole number read from what was stored, kept between the least and the most, else the fallback. */
export function readSwitchCount(value: unknown, least: number, most: number, fallback: number): number {
  const held = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim() || NaN) : NaN;
  if (!Number.isFinite(held)) return fallback;
  return Math.max(least, Math.min(most, Math.round(held)));
}

/** As far across or down as a cell a switch names may lie, counted from nought. */
export const MAX_SWITCH_CELL = MAX_CELL_INDEX;

/** A cell's column or row read from what was stored: a whole number from nought to the most, else nought. */
export function readSwitchCell(value: unknown): number {
  return readSwitchCount(value, 0, MAX_SWITCH_CELL, 0);
}
