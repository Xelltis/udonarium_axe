import { appspotRootOf, parseAppspotCharacter } from '@axe/domain/character/import/appspot-character-parser';
import {
  asString,
  classifyScalar,
  ImportedCharacter,
  ImportedField,
} from '@axe/domain/character/import/imported-character';
import { SheetLayout, SheetReading, SheetReads } from '@axe/domain/character/import/sheet-layout';
import { APPSPOT_NUMBERS } from '@axe/domain/character/import/system-profiles/appspot-numbers';
import { buildBbtAppspotCharacter } from '@axe/domain/character/import/system-profiles/bbt-appspot-profile';
import { resolveAppspotDicebot } from '@axe/domain/character/import/system-profiles/dicebot-map';
import { buildDx3AppspotCharacter } from '@axe/domain/character/import/system-profiles/dx3-appspot-profile';
import { addGeneralStatuses, fillFromGeneral } from '@axe/domain/character/import/system-profiles/profile-fill';
import {
  buildPsychoFictionCharacter,
  nameResources,
} from '@axe/domain/character/import/system-profiles/psychofiction-appspot';
import { PF_APPSPOT_SYSTEMS } from '@axe/domain/character/import/system-profiles/psychofiction-systems';
import { completeFromSheet } from '@axe/domain/character/import/system-profiles/sheet-completion';
import { appspotLayout } from '@axe/domain/character/import/system-profiles/sheet-layouts';
import { buildStellarAppspotCharacter } from '@axe/domain/character/import/system-profiles/stellar-appspot-profile';

/** What the page keeps for itself beside what somebody wrote: the name, the picture, the summary and the skill table. */
const NOT_WRITTEN =
  /^(base\.name|outline|images?|jsonData|display)$|^(skills\.row|learned|dodontof|tekey|discord|ccfolia)/;

/** The slug of a system at the warehouse, and how that system is built. */
const BUILDERS: Record<string, (parsed: unknown) => ImportedCharacter | null> = {
  bbt: buildBbtAppspotCharacter,
  dx3: buildDx3AppspotCharacter,
  stellar: buildStellarAppspotCharacter,
};

/** Builds with the profile for the system, the general reading filling in the values it left out. */
function profileOf(slug: string, parsed: unknown, general: ImportedCharacter | null): ImportedCharacter | null {
  const profile = BUILDERS[slug]?.(parsed) ?? null;
  if (profile) return fillFromGeneral(profile, general);
  const pfConfig = PF_APPSPOT_SYSTEMS[slug];
  const table = pfConfig ? buildPsychoFictionCharacter(parsed, pfConfig) : null;
  return table
    ? nameResources(fillFromGeneral(addGeneralStatuses(table, general), general), pfConfig.resourceLabels)
    : null;
}

/**
 * Reads a warehouse character: its numbers and palette by its system, and the rest as the page of that system
 * has it.
 *
 * `systemHint` is the system slug the sheet was fetched under. Without it, or for a system with no page known
 * here, the sheet keeps the general reading. The system's dice bot is given where the data names none.
 */
export function parseAppspotCharacterForSystem(parsed: unknown, systemHint?: string): ImportedCharacter | null {
  const slug = (systemHint ?? '').trim().toLowerCase();
  const general = parseAppspotCharacter(parsed);
  if (!general) return null;

  const layout = appspotLayout(slug);
  const root = appspotRootOf(parsed);
  const reads = new SheetReads(root);
  const profile = profileOf(slug, reads.record, general);
  const isOfSystem = layout != null && (profile != null || new SheetReading(root, layout).sections().length > 0);
  const character = profile ?? (isOfSystem ? { ...general, statuses: [], params: [], sections: [] } : general);
  if (character.dicebot.trim() === '') character.dicebot = resolveAppspotDicebot(slug);
  if (!isOfSystem) return character;
  // The table of skills shows which of them are learnt.
  if (character.skillTables.length > 0) reads.take('learned[].name', 'learned[].judge');
  completeFromSheet(character, root, layout, reads, profile ? undefined : APPSPOT_NUMBERS[slug]);
  const unheaded = unheadedWords(root, layout, reads);
  if (unheaded.length > 0)
    character.sections.push({ label: '見出しのない項目', groups: [{ label: '基本', fields: unheaded }] });
  return character;
}

/**
 * The words somebody wrote under keys the page to fill in has no heading for, which it only puts there once it is
 * open. They go by those keys, as nothing here says what they are.
 */
function unheadedWords(root: Record<string, unknown>, layout: SheetLayout, reads: SheetReads): ImportedField[] {
  const known = new Set(layout.flatMap((block) => Object.keys(block.fields ?? block.grid ?? block.list ?? {})));
  const fields: ImportedField[] = [];
  const visit = (value: unknown, path: string): void => {
    if (value != null && typeof value === 'object') {
      for (const [name, inside] of Object.entries(value)) visit(inside, path === '' ? name : `${path}.${name}`);
      return;
    }
    const words = asString(value).trim();
    const key = path.replace(/\.\d+(?=\.|$)/g, '[]');
    if (known.has(key) || reads.has(key) || NOT_WRITTEN.test(key) || !/[ぁ-んァ-ヶ一-龠]/.test(words)) return;
    fields.push({ label: path, ...classifyScalar(words) });
  };
  visit(root, '');
  return fields;
}
