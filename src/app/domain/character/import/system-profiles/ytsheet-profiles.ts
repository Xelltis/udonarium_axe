import {
  asString,
  ImportedCharacter,
  ImportedStatus,
  toFiniteNumber,
} from '@axe/domain/character/import/imported-character';
import { SheetReads } from '@axe/domain/character/import/sheet-layout';
import { resolveYtsheetDicebot } from '@axe/domain/character/import/system-profiles/dicebot-map';
import { completeFromSheet } from '@axe/domain/character/import/system-profiles/sheet-completion';
import { ytsheetLayout } from '@axe/domain/character/import/system-profiles/sheet-layouts';
import {
  buildYtsheetAr2eCharacter,
  isYtsheetAr2eCharacter,
} from '@axe/domain/character/import/system-profiles/ytsheet-ar2e-profile';
import { YTSHEET_NUMBERS } from '@axe/domain/character/import/system-profiles/ytsheet-numbers';
import {
  isYtsheetCharacter,
  parseYtsheetCharacter,
  ytsheetCharacterOf,
} from '@axe/domain/character/import/ytsheet-character-parser';

/** The system a sheet of the service belongs to: its address says so, and two systems are told by what they hold. */
export function ytsheetSystemOf(parsed: unknown): string {
  const record = asRecord(parsed);
  if (!record) return '';
  const place = /\/([a-z0-9.]+)\/(?:index\.cgi)?\?id=/i.exec(asString(record['sheetURL']))?.[1].toLowerCase();
  if (place) return place;
  if (isYtsheetAr2eCharacter(parsed)) return 'ar2e';
  return typeof record['characterName'] === 'string' && 'sttStr' in record && 'bonusStr' in record ? 'sw2.5' : '';
}

/** What the piece spends, as the sheet itself says for the tools it is shown to: `{ "HP": "32/40" }`, or a count with no most to it. */
function unitStatuses(record: Record<string, unknown>): ImportedStatus[] {
  const units = Array.isArray(record['unitStatus']) ? record['unitStatus'] : [];
  return units
    .flatMap((unit) => Object.entries(asRecord(unit) ?? {}))
    .flatMap(([label, said]) => {
      const [now, most] = asString(said)
        .split('/')
        .map((part) => toFiniteNumber(part.trim(), Number.NaN));
      if (!Number.isFinite(now)) return [];
      return Number.isFinite(most)
        ? [{ label, value: now, max: most }]
        : [{ label, value: now, max: now, rises: true }];
    });
}

/**
 * Reads a character of the sheet service: its numbers and palette by its system, and the rest as the page of
 * that system has it.
 *
 * A system with no page known here is read by the general parser. Null for anything else.
 */
export function parseYtsheetCharacterForSystem(parsed: unknown): ImportedCharacter | null {
  const written = asRecord(parsed);
  const record = written && unescaped(written);
  const system = ytsheetSystemOf(record);
  const layout = ytsheetLayout(system);
  if (!record || !(isYtsheetCharacter(record) || system !== '')) return null;
  if (!layout) return system === 'ar2e' ? buildYtsheetAr2eCharacter(record) : parseYtsheetCharacter(record);

  const reads = new SheetReads(record);
  const profile = system === 'ar2e' ? buildYtsheetAr2eCharacter(reads.record) : null;
  const character = profile ?? ytsheetCharacterOf(record);
  character.dicebot = resolveYtsheetDicebot(system) || character.dicebot;
  const units = unitStatuses(record);
  if (units.length > 0) character.statuses = units;
  return completeFromSheet(character, record, layout, reads, profile ? undefined : YTSHEET_NUMBERS[system]);
}

/** A sheet with its text as it was typed: the service hands it over written for a page of its own. */
function unescaped(record: Record<string, unknown>): Record<string, unknown> {
  const typed = (text: string): string =>
    text
      .replace(/&lt;br\s*\/?&gt;|<br\s*\/?>/gi, '\n')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, typeof value === 'string' ? typed(value) : value])
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
