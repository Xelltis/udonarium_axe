import { SCENARIO_PACK_TAG } from '@axe/core/storage/scenario-pack-archive';
import { CARRIED_IDENTIFIER } from '@axe/core/sync/carried-identifiers';
import { generateUuid } from '@axe/core/util/uuid';
import { freshKey, sceneCastOf, writeSceneCast } from '@axe/domain/scene/scene-cast';

/** The kinds of thing a part of a scenario may be, in the order they are listed. */
export const PACK_KINDS = [
  'scene',
  'table',
  'character',
  'card',
  'note',
  'scenarioText',
  'cutIn',
  'effect',
  'diceTable',
] as const;

export type PackKind = (typeof PACK_KINDS)[number];

/** Which kind each saved element is; one of any other name is no part of a scenario. */
const KIND_OF_TAG: Readonly<Record<string, PackKind>> = {
  'board-scene': 'scene',
  'game-table': 'table',
  character: 'character',
  card: 'card',
  'card-stack': 'card',
  'text-note': 'note',
  'scenario-text': 'scenarioText',
  'cut-in': 'cutIn',
  'effect-preset': 'effect',
  'dice-table': 'diceTable',
};

const SCENE_TAG = 'board-scene';
const TABLE_TAG = 'game-table';
const CHARACTER_TAG = 'character';

/** The version of the shape the parts are written in, for a later one to tell by. */
const PACK_VERSION = '1';

/** One thing in some saved data that may be added to a room on its own. */
export interface PackItem {
  readonly kind: PackKind;
  /** What it is told from the others by: the identifier written with it. */
  readonly identifier: string;
  readonly name: string;
  /** The folder it is filed in, as a path; empty for none. */
  readonly folder: string;
  readonly element: Element;
}

/** Whether an element name is one a part of a scenario goes by, and which kind it is. */
export function packKindOf(tagName: string): PackKind | null {
  return KIND_OF_TAG[tagName] ?? null;
}

/** Writes the parts, each as it is saved with every identifier carried, under one element. */
export function writeScenarioPack(parts: readonly string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><${SCENARIO_PACK_TAG} version="${PACK_VERSION}">${parts.join('')}</${SCENARIO_PACK_TAG}>`;
}

/**
 * What the data holds that may be added on its own, in the order of the kinds: the parts of a scenario,
 * or as many of a whole room's things as are such.
 */
export function packItemsOf(root: Element): PackItem[] {
  const items = Array.from(root.children).flatMap((element) => {
    const kind = packKindOf(element.tagName);
    if (!kind) return [];
    return [
      { kind, identifier: writtenIdentifierOf(element), name: nameOf(element), folder: folderOf(element), element },
    ];
  });
  return items.sort((a, b) => PACK_KINDS.indexOf(a.kind) - PACK_KINDS.indexOf(b.kind));
}

/**
 * Has everything a room save holds say an identifier, as the parts of a scenario do, and ties each scene
 * to the table beside it that it names. A room save leaves out most identifiers, a table's among them, so
 * that a scene brought in alone would be tied by name to a table of the room it comes into.
 */
export function carryRoomIdentifiers(root: Element): void {
  const tables = new Map<string, string>();
  for (const element of root.children) {
    if (!packKindOf(element.tagName)) continue;
    const identifier = writtenIdentifierOf(element) || generateUuid();
    element.setAttribute(CARRIED_IDENTIFIER, identifier);
    const name = element.getAttribute('name') ?? '';
    if (element.tagName === TABLE_TAG && !tables.has(name)) tables.set(name, identifier);
  }
  for (const element of root.children) {
    if (element.tagName !== SCENE_TAG) continue;
    const table = tables.get(element.getAttribute('tableName') ?? '');
    if (table) element.setAttribute('tableIdentifier', table);
  }
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** The same, to ask whether one stands somewhere within, as in the name of a row of a sheet. */
const UUID_WITHIN = new RegExp(UUID.source, 'i');

/** The kinds the app comes with some of, each under one identifier in every room. */
const COMES_WITH_APP: ReadonlySet<string> = new Set(['cut-in', 'effect-preset']);

/** Whether an identifier was drawn for a thing, rather than being a name set for it. */
export function isDrawnIdentifier(identifier: string): boolean {
  return identifier !== '' && identifier.replace(UUID, '') === '';
}

/**
 * Whether a saved thing is one the app comes with, the same in every room, such as a cut-in or an effect of
 * its own. What the first room is laid out with goes by set names too, a piece or a table there, but is the
 * room's to make its own, and is none of these.
 */
export function comesWithApp(element: Element): boolean {
  const identifier = writtenIdentifierOf(element);
  return COMES_WITH_APP.has(element.tagName) && identifier !== '' && !isDrawnIdentifier(identifier);
}

/** Finds any of some set names where one stands as a word of its own, in a field or among other words. */
export function mentionsOf(names: Iterable<string>): RegExp | null {
  const written = [...names].filter((name) => name !== '').sort((a, b) => b.length - a.length);
  if (written.length < 1) return null;
  const escaped = written.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![\\w-])(?:${escaped.join('|')})(?![\\w-])`, 'g');
}

/**
 * Gives everything in the data an identifier of its own that nothing goes by yet, and every mention of
 * one of them, in whatever field or words it stands, the new one, so that the data may be added to a room
 * that has some of it already and still point at itself alone. The marks scenes name pieces by are made
 * anew alike.
 *
 * Only the data's own identifiers are changed: a user, a picture or a thing left out of it goes on being
 * named as it was, and so does what the app comes with (see {@link comesWithApp}).
 */
export function giveFreshIdentifiers(root: Element): void {
  const kept = new Set(Array.from(root.children).filter(comesWithApp));
  const own = Array.from(root.children)
    .filter((child) => !kept.has(child))
    .flatMap((child) => [child, ...child.querySelectorAll('*')]);
  const written = new Set(
    own.flatMap((element) =>
      [element.getAttribute(CARRIED_IDENTIFIER), element.getAttribute('identifier')].flatMap((one) => one || [])
    )
  );
  const drawn = new Map<string, string>();
  const named = new Map<string, string>();
  for (const identifier of written) {
    if (isDrawnIdentifier(identifier)) drawn.set(identifier.toLowerCase(), generateUuid());
    else if (!UUID_WITHIN.test(identifier)) named.set(identifier, generateUuid());
  }
  // A row of a sheet goes by its piece's name after its own, as `common_` and the piece's, and goes on so.
  for (const identifier of named.keys()) {
    const at = [...identifier.matchAll(/_/g)]
      .map(({ index }) => index)
      .find((index) => named.has(identifier.slice(index + 1)));
    if (at !== undefined) named.set(identifier, identifier.slice(0, at + 1) + named.get(identifier.slice(at + 1))!);
  }
  const mentions = mentionsOf(named.keys());
  const renamed = (text: string) => {
    const set = mentions ? text.replace(mentions, (found) => named.get(found) ?? found) : text;
    return set.replace(UUID, (found) => drawn.get(found.toLowerCase()) ?? found);
  };
  for (const element of root.querySelectorAll('*')) {
    for (const name of element.getAttributeNames()) {
      const value = element.getAttribute(name) ?? '';
      const next = renamed(value);
      if (next !== value) element.setAttribute(name, next);
    }
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType !== Node.TEXT_NODE && child.nodeType !== Node.CDATA_SECTION_NODE) continue;
      const next = renamed(child.nodeValue ?? '');
      if (next !== child.nodeValue) child.nodeValue = next;
    }
  }
  giveFreshSceneKeys(root);
}

function giveFreshSceneKeys(root: Element): void {
  const fresh = new Map<string, string>();
  for (const piece of root.querySelectorAll(`${CHARACTER_TAG}[sceneKey]`)) {
    const key = piece.getAttribute('sceneKey') ?? '';
    if (!key) continue;
    if (!fresh.has(key)) fresh.set(key, freshKey(new Set(fresh.values())));
    piece.setAttribute('sceneKey', fresh.get(key)!);
  }
  for (const scene of root.querySelectorAll(SCENE_TAG)) {
    const cast = sceneCastOf(scene.getAttribute('castMembers'));
    if (!cast || cast.length < 1) continue;
    const renamed = cast.map((member) => ({ ...member, key: fresh.get(member.key) ?? member.key }));
    scene.setAttribute('castMembers', writeSceneCast(renamed));
  }
}

function writtenIdentifierOf(element: Element): string {
  return element.getAttribute(CARRIED_IDENTIFIER) || element.getAttribute('identifier') || '';
}

/** What a thing is called: by its own name or title, or by that written on its sheet. */
function nameOf(element: Element): string {
  const own = element.getAttribute('name') || element.getAttribute('title');
  if (own) return own;
  const common = Array.from(element.querySelectorAll('data[name="common"]'))[0];
  const written = Array.from(common?.children ?? []).find((row) =>
    ['name', 'title'].includes(row.getAttribute('name') ?? '')
  );
  return (written?.textContent ?? '').trim();
}

function folderOf(element: Element): string {
  return (element.getAttribute('folderName') ?? '').trim();
}
