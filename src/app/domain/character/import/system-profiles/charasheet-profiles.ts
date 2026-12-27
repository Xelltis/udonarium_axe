import { parseCharasheetCharacter } from '@axe/domain/character/import/charasheet-character-parser';
import { ImportedCharacter } from '@axe/domain/character/import/imported-character';
import { SheetReads } from '@axe/domain/character/import/sheet-layout';
import { buildAra2CharasheetCharacter } from '@axe/domain/character/import/system-profiles/ara2-charasheet-profile';
import { CHARASHEET_NUMBERS } from '@axe/domain/character/import/system-profiles/charasheet-numbers';
import {
  charasheetCharacterOf,
  charasheetGameOf,
} from '@axe/domain/character/import/system-profiles/charasheet-shared';
import { buildCoc6CharasheetCharacter } from '@axe/domain/character/import/system-profiles/coc6-charasheet-profile';
import { buildCoc7CharasheetCharacter } from '@axe/domain/character/import/system-profiles/coc7-charasheet-profile';
import { resolveCharasheetDicebot } from '@axe/domain/character/import/system-profiles/dicebot-map';
import { fillFromGeneral } from '@axe/domain/character/import/system-profiles/profile-fill';
import { completeFromSheet } from '@axe/domain/character/import/system-profiles/sheet-completion';
import { charasheetLayout } from '@axe/domain/character/import/system-profiles/sheet-layouts';

/** The token the archive uses for a system with a reading of its own, and how that system is built. */
const BUILDERS: Record<string, (parsed: unknown) => ImportedCharacter | null> = {
  coc: buildCoc6CharasheetCharacter,
  coc7: buildCoc7CharasheetCharacter,
  ara2: buildAra2CharasheetCharacter,
};

/**
 * Reads an archive sheet: its numbers and palette by its system, and the rest as the page of that system has it.
 *
 * A system with no page known here is read by the general parser. Null for anything but an archive sheet.
 */
export function parseCharasheetCharacterForSystem(parsed: unknown): ImportedCharacter | null {
  const game = charasheetGameOf(parsed);
  const general = parseCharasheetCharacter(parsed);
  if (!general) return null;

  const layout = charasheetLayout(game);
  const reads = new SheetReads(parsed);
  const profile = BUILDERS[game]?.(reads.record) ?? null;
  const dicebot = resolveCharasheetDicebot(game);
  if (!layout) {
    const character = profile ? fillFromGeneral(profile, general) : general;
    return { ...character, dicebot: character.dicebot || dicebot };
  }
  const record = parsed as Record<string, unknown>;
  const numbers = profile ? undefined : CHARASHEET_NUMBERS[game];
  return completeFromSheet(profile ?? charasheetCharacterOf(record, dicebot), record, layout, reads, numbers);
}
