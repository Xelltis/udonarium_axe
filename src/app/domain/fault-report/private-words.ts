/** What stands in a report for something of the room or the people in it. */
export const HIDDEN = '●●';

/** The shortest name looked for among the words of a fault; one letter alone stands in too many of them. */
const SHORTEST_NAME = 2;

const URL_WORDS = /\b(?:https?|wss?|blob|file|data):[^\s"'<>)\]]+/gi;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LONG_HEX = /\b[0-9a-f]{32,}\b/gi;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

/**
 * The words of a fault with nothing in them that tells of the room or of anyone in it: every name given is hidden, and
 * so are addresses, mail addresses and what identifies a thing or a person.
 *
 * An address keeps only the name of the script it points into, with its line, which tells where a fault came from; its
 * host, its query and what stands after its `#`, where an invitation carries the password of a room, are left out.
 */
export function withoutPrivateWords(text: string, names: Iterable<string>): string {
  const scrubbed = text
    .replace(URL_WORDS, scriptPlaceOf)
    .replace(EMAIL, HIDDEN)
    .replace(UUID, HIDDEN)
    .replace(LONG_HEX, HIDDEN)
    .replace(IPV4, HIDDEN);
  const sought = [...new Set(names)].map((name) => name.trim()).filter((name) => name.length >= SHORTEST_NAME);
  return sought.sort((a, b) => b.length - a.length).reduce((words, name) => words.replaceAll(name, HIDDEN), scrubbed);
}

function scriptPlaceOf(address: string): string {
  return /\/([\w.-]+\.m?js(?::\d+){0,2})$/.exec(address)?.[1] ?? HIDDEN;
}
