import { normalizeSearchText } from '@axe/core/util/text-search';
import { withInlineStampsAsSpaces } from '@axe/domain/chat/inline-stamp';

/** `position` counts from 1, the way every portrait picker in the app numbers them. */
export type PortraitCommand =
  { type: 'none' } | { type: 'hide' } | { type: 'index'; position: number } | { type: 'name'; name: string };

export interface ImageNameEntry {
  label: string;
  identifier: string;
  /** Whether it is in the folder of portraits in use, whose names are told before the others'. */
  isInUse?: boolean;
}

export interface ImageIdentifierResult {
  identifier: string;
  index: number;
}

/** Where a trailing portrait command sits in a line: `from` is the `@`, `to` the end of its word. */
export interface PortraitCommandSite {
  command: Exclude<PortraitCommand, { type: 'none' }>;
  from: number;
  to: number;
}

const PORTRAIT_TAIL = /\s[@＠](\S+)\s*$/i;

/**
 * Finds the `@name`, `@3` or `@hide` at the end of a line, which picks the portrait it is spoken
 * with, and where it stands.
 *
 * The command must follow a space, so an address such as `mail@example.com` is not one. Full-width
 * `＠` counts too. A stamp put inside the line ends the command as a space does, so one put right
 * after it leaves the command at the end of the line.
 */
export function portraitCommandSite(text: string): PortraitCommandSite | null {
  const match = PORTRAIT_TAIL.exec(' ' + withInlineStampsAsSpaces(text));
  if (!match) return null;
  const token = match[1];
  const from = match.index;
  const to = from + 1 + token.length;
  const normalized = normalizeSearchText(token);
  if (normalized === 'hide') return { command: { type: 'hide' }, from, to };
  if (/^\d+$/.test(normalized)) return { command: { type: 'index', position: parseInt(normalized, 10) }, from, to };
  return { command: { type: 'name', name: token }, from, to };
}

/**
 * Reads an `@name`, `@3` or `@hide` at the end of a line, which picks the portrait it is spoken
 * with.
 *
 * Full-width `＠` counts too. Anything else at the end of the line reads as no command.
 */
export function parsePortraitCommand(text: string): PortraitCommand {
  return portraitCommandSite(text)?.command ?? { type: 'none' };
}

/**
 * Whether a portrait can be picked by its name at the end of a line: `@name` written there reads
 * back as that name. A name with a space in it does not, as the command is one word, nor one read
 * as a position or as `hide`.
 */
export function portraitNamedAtLineEnd(name: string): boolean {
  const command = portraitCommandSite(`@${name}`)?.command;
  return command?.type === 'name' && command.name === name;
}

/**
 * The line with its trailing portrait command taken off, and the space after it, so the command
 * itself is never shown; a stamp after it stays.
 */
export function stripPortraitCommand(text: string): string {
  const site = portraitCommandSite(text);
  if (!site) return text;
  return text.slice(0, site.from) + text.slice(site.to).replace(/^\s+/, '');
}

/**
 * Finds the portrait a name picks: an exact label first, else the first label that starts with it;
 * one in the folder of portraits in use before any other, so a character whose every folder has a
 * portrait of the name speaks with the one of the shape it is in.
 *
 * Labels and the name are compared after search normalisation, so width and case do not matter. No
 * match, or an empty name, answers an empty identifier at index 0.
 */
export function findImageIdentifierByName(entries: ImageNameEntry[], name: string): ImageIdentifierResult {
  const wanted = normalizeSearchText(name);
  if (wanted.length < 1) return { identifier: '', index: 0 };

  const labels = entries.map((entry) => normalizeSearchText(entry.label));
  const isInUse = (i: number) => entries[i].isInUse === true;
  const isWanted = (i: number) => labels[i] === wanted;
  const isBegun = (i: number) => labels[i].startsWith(wanted);
  const tellings = [
    (i: number) => isInUse(i) && isWanted(i),
    (i: number) => isInUse(i) && isBegun(i),
    isWanted,
    isBegun,
  ];

  for (const tells of tellings) {
    const index = entries.findIndex((_entry, i) => tells(i));
    if (index >= 0) return { identifier: entries[index].identifier, index };
  }

  return { identifier: '', index: 0 };
}
