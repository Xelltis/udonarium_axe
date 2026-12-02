import { BuffAppearance, parseBuffAppearance } from '@axe/domain/character/buff-appearance';
import { isPieceResetCommand, parseBuffClearanceCommand } from '@axe/domain/character/buff-bulk-removal';
import {
  buffCommandKind,
  halfWidthBuffCommand,
  readBuffStacking,
  removedBuffName,
  splitBuffRounds,
} from '@axe/domain/character/buff-command';
import { type BuffKind, buffKindMarkPicked } from '@axe/domain/character/buff-kind';
import { BuffPileOn } from '@axe/domain/character/buff-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { StatusAilment } from '@axe/domain/character/status-ailment';
import { resourceCommandSites } from '@axe/domain/data/resource-command-words';
import type { ResourceSlot } from '@axe/domain/data/resource-slot';

export interface RemoteControllerSelect {
  /** The item the buttons point at. Empty where none has been picked out. */
  name: string;
  nowOrMax: ResourceSlot;
  dispName: string;
}

export interface ParsedBuffInput {
  buffname: string;
  sub: string;
  round: number;
  bufftext: string;
  appearance: BuffAppearance;
  /** What second helping the line asks for on a buff already standing. */
  piles: BuffPileOn;
}

/**
 * Reads a line typed into the remote controller's buff field as a buff to put on the targets.
 *
 * The words are, separated by spaces: the buff's name, an optional note such as `攻撃+2`, an optional
 * number of rounds (3 when missing or not a number), and then any colour, timing, `@trigger` or
 * icon words; a timing in place of the rounds reads as the rounds left out. A `+` in front of the
 * name asks for the note's number to be added to a buff of that name already standing rather than
 * written over it, and `++` lengthens it by the rounds asked for as well. The chat line announcing
 * it joins the words with slashes and marks the rounds with `R`, leaving them out for a buff that
 * never runs out. An empty line is null.
 */
export function parseBuffInput(text: string): ParsedBuffInput | null {
  const parts = text.split(/\s+/);
  if (parts.length === 0 || parts[0] === '') return null;
  const marked = parts[0].match(/^([+＋]{1,2})(?=[^+＋])/);
  const piles: BuffPileOn = marked ? (marked[1].length > 1 ? 'extend' : 'stack') : 'none';
  if (marked) parts[0] = parts[0].slice(marked[1].length);
  const buffname = parts[0];
  let bufftext = parts[0];
  let sub = '';
  let round = 3;
  if (parts.length > 1) {
    sub = parts[1];
    bufftext += '/' + parts[1];
  }
  const { rounds, look } = splitBuffRounds(parts.slice(2));
  if (rounds !== undefined) {
    round = parseInt(rounds);
    if (Number.isNaN(round)) round = 3;
  }
  const appearance = parseBuffAppearance(look);
  if (appearance.timing !== 'none') bufftext += '/' + round + 'R';
  for (const token of look) bufftext += '/' + token;
  return { buffname, sub, round, bufftext, appearance, piles };
}

/**
 * The kind to write on the buff the form lays, or null to write none: what was picked on the form,
 * as {@link buffKindMarkPicked} reads it, unless the line typed says the kind itself, which wins and
 * is already on the look.
 */
export function chosenKindMark(
  appearance: BuffAppearance,
  picked: BuffKind | null,
  name: string,
  ailments: readonly StatusAilment[]
): BuffKind | null {
  return appearance.kind === undefined ? buffKindMarkPicked(picked, name, ailments) : null;
}

/**
 * The chat line that takes the buff of this name off the pieces it is aimed at, `t&name-`, to be
 * said aimed at them so that the chat's own command does the taking off and the telling.
 *
 * Null where the chat would read that line as anything but taking that one buff off, by the readers
 * the chat carries a line out with: `&R-` counts every buff down, `&*-` and `&*デバフ-` clear the
 * pieces, `&リセット-` resets them, and a colon or an ampersand in the name splits the line into
 * other commands.
 */
export function buffRemovalLineOf(name: string): string | null {
  const line = `t&${name}-`;
  const words = resourceCommandSites(line);
  if (words.sweeps.length > 0 || words.resources.length > 0 || words.buffs.length !== 1) return null;
  const command = halfWidthBuffCommand(words.buffs[0].command);
  if (isPieceResetCommand(command) || parseBuffClearanceCommand(command)) return null;
  const read = readBuffStacking(command);
  if (read.piles !== 'none' || buffCommandKind(read.command) !== 'remove') return null;
  return removedBuffName(read.command) === name ? line : null;
}

/**
 * Puts the same buff on each of the given characters for the given number of rounds; a buff one
 * already has starts over with the new values.
 */
export function addBuffRound(
  characters: GameCharacter[],
  name: string,
  info: string,
  round: number,
  appearance: BuffAppearance = {}
): void {
  for (const character of characters) {
    character.buffs.addRound(name, info, round, appearance);
  }
}

/**
 * Puts the same buff on each of the given characters, adding its note's number to whatever a buff
 * of that name already carries instead of writing over it.
 *
 * `extend` lengthens each buff by the rounds asked for as well, rather than leaving whichever
 * count is longer.
 */
export function pileBuffRound(
  characters: GameCharacter[],
  piles: Exclude<BuffPileOn, 'none'>,
  name: string,
  info: string,
  round: number,
  appearance: BuffAppearance = {}
): void {
  for (const character of characters) {
    if (piles === 'extend') character.buffs.extendRound(name, info, round, appearance);
    else character.buffs.stackRound(name, info, round, appearance);
  }
}

/** Steps every buff on the given pieces down a round, and names the pieces it touched. */
export function decreaseBuffRound(characters: readonly GameCharacter[]): string {
  return actOnBuffs(characters, (character) => character.buffs.decreaseRound());
}

/** Clears the buffs that have run out on the given pieces, and names the pieces it touched. */
export function deleteZeroRoundBuffs(characters: readonly GameCharacter[]): string {
  return actOnBuffs(characters, (character) => character.buffs.deleteZeroRound());
}

function actOnBuffs(characters: readonly GameCharacter[], act: (character: GameCharacter) => void): string {
  if (characters.length < 1) return '';
  const names: string[] = [];
  for (const character of characters) {
    act(character);
    names.push(`[${saidNameOf(character)}]`);
  }
  return names.join('');
}
