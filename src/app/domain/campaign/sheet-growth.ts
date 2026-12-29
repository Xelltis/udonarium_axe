import type { GameCharacter } from '@axe/domain/character/game-character';
import { PIECE_SETTING_SECTIONS } from '@axe/domain/character/piece-setting';
import type { DataElement } from '@axe/domain/data/data-element';

/** What the numbers on a piece's sheet were, each by where it stands on the sheet. */
export interface PieceSheet {
  readonly name: string;
  readonly numbers: Readonly<Record<string, number>>;
}

/** A number of a sheet that is another than it was. */
export interface SheetChange {
  /** What it is called, with what it stands under where the sheet has another of that name. */
  readonly label: string;
  /** What it was, or null for one the sheet did not have. */
  readonly from: number | null;
  readonly to: number;
}

export interface PieceGrowth {
  readonly name: string;
  readonly changes: readonly SheetChange[];
}

const UNDER = '\u001f';

/**
 * The numbers on the sheet of a piece that say what it has become. A resource is read by the most it may hold, as how
 * much is left of it is the hurt of one evening, and what lies on the piece for a while is no part of its sheet.
 */
export function sheetOf(piece: GameCharacter): PieceSheet {
  const numbers: Record<string, number> = {};
  for (const section of piece.detailDataElement?.children ?? []) {
    if (!PIECE_SETTING_SECTIONS.has(section.name)) collect(section, [], numbers);
  }
  return { name: piece.name, numbers };
}

/**
 * What became of the pieces between two sessions, by the names they go by. One met for the first time has nothing to be
 * measured against and is left out, and so is one nothing changed on.
 */
export function growthBetween(before: readonly PieceSheet[], after: readonly PieceSheet[]): PieceGrowth[] {
  return after.flatMap(({ name, numbers }) => {
    const was = before.find((sheet) => sheet.name === name)?.numbers;
    if (!was) return [];
    const changes = Object.entries(numbers).flatMap(([path, to]) => {
      const from = was[path] ?? null;
      if (from === to || (from === null && to === 0)) return [];
      return [{ label: labelOf(path, numbers), from, to }];
    });
    return changes.length > 0 ? [{ name, changes }] : [];
  });
}

function collect(element: DataElement, above: readonly string[], numbers: Record<string, number>): void {
  const path = [...above, `${element.name ?? ''}`.trim()];
  if (element.children.length > 0) {
    for (const child of element.children) collect(child, path, numbers);
    return;
  }
  const number = numberOf(element.value);
  const key = path.join(UNDER);
  if (number !== null && path.at(-1) && !(key in numbers)) numbers[key] = number;
}

function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(value)) return null;
  return Number(value);
}

function labelOf(path: string, numbers: Readonly<Record<string, number>>): string {
  const parts = path.split(UNDER);
  const own = parts.at(-1)!;
  const isAlone = Object.keys(numbers).filter((other) => other.split(UNDER).at(-1) === own).length < 2;
  return isAlone ? own : parts.slice(-2).join(' / ');
}
