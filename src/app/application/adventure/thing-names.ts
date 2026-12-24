import type { RulesWords } from '@axe/application/adventure/rules-words';
import { thingOfId } from '@axe/domain/rules5e/struck-things';
import { sectionOfId } from '@axe/domain/rules5e/wall-sections';

/** The group of words the things that may be struck and broken are told by. */
export const THING_WORDS = 'feature.dungeonRun.tale';

/** What a thing takes its name from. */
interface ThingNames {
  readonly words: RulesWords;
  /** The name somebody goes by, by their id. */
  readonly nameOf: (id: string) => string;
  /** One of the words of {@link THING_WORDS}, with what stands in it. */
  readonly say: (key: string, params: Record<string, unknown>) => string;
}

/**
 * What a thing that may be struck and broken is called, by its id: a section of a wall by its spell and its place along
 * it counted from one, where the wall is not struck whole; what holds somebody by whom it holds; and what a creature
 * has by whose it is, and by which of several; a hand a spell made or the container of a soul by whose spell; what a
 * spell imprisons somebody in by whom; the double a spell made of somebody by whose it is; and something of the place by
 * what it is. Nothing for the id of anything else.
 */
export function thingName(id: string, { words, nameOf, say }: ThingNames): string | undefined {
  const section = sectionOfId(id);
  if (section) {
    const what = words.doing(section.spell);
    return section.at === undefined ? what : say('section', { what, at: section.at + 1 });
  }
  const thing = thingOfId(id);
  if (!thing) return undefined;
  if (thing.is === 'fixture') return say(`fixture.${thing.kind ?? thing.sort}`, {});
  if (thing.is === 'hand') return say('madeHand', { who: nameOf(thing.of) });
  if (thing.is === 'jar') return say('jar', { who: nameOf(thing.of) });
  if (thing.is === 'prison') return say('prison', { who: nameOf(thing.who) });
  if (thing.is === 'double') return say('double', { who: nameOf(thing.of) });
  if (thing.is === 'toy') return words.good('device-toy');
  const what = words.doing(thing.name);
  if (thing.is === 'tie') return say('tie', { who: nameOf(thing.who), what });
  const who = nameOf(thing.of);
  return thing.nth === undefined ? say('whose', { who, what }) : say('whoseNth', { who, what, at: thing.nth + 1 });
}
