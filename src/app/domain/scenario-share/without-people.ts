/**
 * What a saved thing says of the people of the room it was saved in, by the start of the attribute: who it belongs to
 * and who it is shown to. A list is written an attribute to each of what it holds, `name.0` and on.
 */
const OF_PEOPLE = ['owner', 'disclosureUserIds'] as const;

/** What a tab of the chat keeps of a session: who reads it, whose portraits stand in it, and how much was said. */
const OF_SESSION = [
  'readers',
  'readerNames',
  'imageIdentifier',
  'imageCharactorName',
  'imageIdentifierZpos',
  'vnPortraitResetAt',
  'pinnedTargetNumber',
  'count',
] as const;

/**
 * What of a room is the play of it rather than the scenario: what was put on lines of chat, a party on its way,
 * when those who play it meet next, and what they would rather not meet in it.
 */
const PLAYED = ['chat-reaction', 'dungeon-run', 'schedule-poll', 'safety-line'] as const;

/** The places a thing may be in that belong to nobody; any other is somebody's hand or their own shelf. */
const NOBODYS_PLACES: ReadonlySet<string> = new Set(['table', 'common', 'graveyard']);
const LINE_TAG = 'chat';

/**
 * What a role handed out says of a play of it: who had it, when, and its back once that was told; and what the plan of a
 * session says of one: the step it is at, by whose clock, and who draws apart.
 */
const OF_A_PLAY = /<(?:handout-role|stage-plan)\s[^<>]*>/g;
const PLAYED_FIELDS: ReadonlySet<string> = new Set([
  'seat',
  'seatName',
  'dealtAt',
  'isTold',
  'told',
  'toldImageIdentifier',
  'isOpen',
  'now',
  'endsAt',
  'pausedLeft',
  'runner',
  'talkTabs',
]);

/** A tag that opens an element. A saved value has its own angle brackets and quotes written as references. */
const OPENING_TAG = /<[\w-]+\s[^<>]*>/g;
const ATTRIBUTE = /\s([\w.-]+)="([^"]*)"/g;

/**
 * A saved room with nothing left in it of the people who played or wrote it: what they own, whom it was shown to and
 * what they hold in hand. A role handed out keeps its back, which whoever runs it next hands out again, and nothing of
 * who had it. It is taken out of the data, not hidden in it, as the file goes to anyone. A card somebody
 * held lies on the table, and a piece they kept to themselves is in the room's own store.
 *
 * The data is read as the words it is written in, as `ObjectSerializer` writes them, so nothing of it can fail to be
 * read and slip through as it was.
 */
export function roomWithoutPeople(xml: string): string {
  const unplayed = withoutElements(xml, PLAYED).replace(OF_A_PLAY, (role) =>
    withAttributes(role, (name, value) => (PLAYED_FIELDS.has(name) ? null : value))
  );
  return withAttributes(unplayed, (name, value) => {
    if (isOneOf(name, OF_PEOPLE)) return null;
    if (name !== 'location.name' || NOBODYS_PLACES.has(value)) return value;
    return value.startsWith('hand:') ? 'table' : 'common';
  });
}

/** What the settings of a room say of the session it was laid out for. */
const OF_A_SESSION_ELSEWHERE = '_yokiLink';

/** The settings of a saved room with nothing of whoever it was set up for. */
export function settingsWithoutPeople(xml: string): string {
  return withAttributes(xml, (name, value) => (name === OF_A_SESSION_ELSEWHERE ? null : value));
}

/** The tabs of a saved chat as they were set up, with nothing said in them. */
export function chatWithoutPeople(xml: string): string {
  return withAttributes(withoutElements(xml, [LINE_TAG]), (name, value) => (isOneOf(name, OF_SESSION) ? null : value));
}

function isOneOf(name: string, names: readonly string[]): boolean {
  return names.some((dropped) => name === dropped || name.startsWith(`${dropped}.`));
}

/** Leaves out every element of these names, with all that is in it; none of them holds another of its own name. */
function withoutElements(xml: string, names: Iterable<string>): string {
  let left = xml;
  for (const name of names) {
    left = left.replace(new RegExp(`<${name}(?:\\s[^<>]*)?(?:/>|(?<!/)>[\\s\\S]*?</${name}>)`, 'g'), '');
  }
  return left;
}

/** Writes every attribute as `change` has it, leaving out those it answers null for. */
function withAttributes(xml: string, change: (name: string, value: string) => string | null): string {
  return xml.replace(OPENING_TAG, (tag) =>
    tag.replace(ATTRIBUTE, (whole, name: string, value: string) => {
      const written = change(name, value);
      if (written === null) return '';
      return written === value ? whole : ` ${name}="${written}"`;
    })
  );
}
