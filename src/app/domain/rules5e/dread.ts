import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { bringBack, dropEffects, GONE } from '@axe/domain/rules5e/conditions';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { fray } from '@axe/domain/rules5e/madness';
import type { Lasting } from '@axe/domain/rules5e/madness-tables';
import { nobodyCalled } from '@axe/domain/rules5e/nobody';
import type { SaveAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * What terrifies those who meet with it, or frays their minds, by the newer book: a wisdom save against how bad it is,
 * which leaves one frightened till it is made at the end of a turn, or takes hit points, half of them where it is made.
 * The kinds are the examples the book gives, three of either.
 */

/** What a place does so to those who put a hand to something there (see `dreadIn`). */
export const PLACE_DREADS = ['apparition', 'nightmare-gate', 'strange-water', 'fiendish-idol'] as const;
export type PlaceDread = (typeof PLACE_DREADS)[number] & HouseName;

/** What a trap does so to whoever sets it off, by the kinds of trap that do. */
export const TRAP_DREADS = ['terrors', 'rift'] as const;
export type DreadId = PlaceDread | (typeof TRAP_DREADS)[number];

/** How bad each is: what the save has to come to, the harm it does to the mind, and how long that leaves its mark. */
const BOOK: Readonly<Record<DreadId, { readonly dc: number; readonly dice?: string; readonly marks?: Lasting }>> = {
  apparition: { dc: 10 },
  terrors: { dc: 15 },
  'nightmare-gate': { dc: 20 },
  'strange-water': { dc: 10, dice: '1d6' },
  'fiendish-idol': { dc: 15, dice: '3d6', marks: 'short' },
  rift: { dc: 20, dice: '9d6', marks: 'long' },
};

/** What dreads go by as they are dealt out by nobody. */
const DREAD = 'dread:';

/** Has something dreadful in a place show itself to some of those there, who stand it as they do (see {@link standDread}). */
export function beholdDread(battle: Battle, of: PlaceDread, those: readonly Fighter[], at: number, draw: Draw): Beat[] {
  if (those.length < 1) return [];
  const shown: Beat = { is: 'beholds', who: those[0].id, name: of, at, whom: those.map(({ id }) => id) };
  return [shown, ...standDread(battle, of, those, { name: of, at }, draw)];
}

/**
 * Has some of those there stand something that terrifies or frays the mind, which goes by a name and is at a cell. Whom
 * the worse of what frays the mind is too much for bears the mark of it (see `fray`), and a rift flings whoever sets it
 * off out of the world till the end of its next turn, which is over at once where no turns are taken.
 */
export function standDread(
  battle: Battle,
  of: DreadId,
  those: readonly Fighter[],
  { name, at }: { readonly name: string; readonly at: number },
  draw: Draw
): Beat[] {
  const { dc, dice, marks } = BOOK[of];
  const nobody = nobodyCalled(`${DREAD}${of}`, name, at);
  const asked: SaveAsked = dice
    ? { save: 'wis', dc, half: true, fail: { damage: [{ dice, type: 'psychic' }] } }
    : { save: 'wis', dc, fail: { conditions: [{ is: 'frightened', until: 'cured', saveEnds: true }] } };
  const beats = askSaves(battle, nobody, [...those], asked, { name }, draw);
  const failed = new Set(beats.flatMap((beat) => (beat.is === 'save' && !beat.made ? [beat.who] : [])));
  if (marks)
    beats.push(...those.filter(({ id }) => failed.has(id)).flatMap((one) => fray(battle, one, marks, name, draw)));
  if (of === 'rift') beats.push(...those.flatMap((one) => fling(battle, one, nobody, name, draw)));
  for (const { effects } of those)
    for (const effect of effects) {
      if (effect.from !== nobody.id) continue;
      if (effect.condition === 'frightened') effect.spot = at;
    }
  for (const one of those) for (const effect of one.effects) if (effect.from === nobody.id) effect.from = one.id;
  return beats;
}

/** Flings somebody out of the world till the end of its next turn, or there and back where no turns are taken. */
function fling(battle: Battle, one: Fighter, nobody: Fighter, name: string, draw: Draw): Beat[] {
  const sure: SaveAsked = { save: 'wis', sure: true, fail: { gone: 'targetEnd' } };
  const beats = askSaves(battle, nobody, [one], sure, { name }, draw);
  if (battle.turn !== '' || !one.gone) return beats;
  return [...beats, ...dropEffects(one, (effect) => effect.name === GONE), ...bringBack(battle, one)];
}
