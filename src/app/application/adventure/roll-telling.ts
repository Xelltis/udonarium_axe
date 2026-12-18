import type { RulesWords } from '@axe/application/adventure/rules-words';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { ShownRoll } from '@axe/core/event/rolls-shown';
import type { RollSeen } from '@axe/domain/adventure/rolls-seen';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';

const GROUP = 'feature.dungeonRun.roll';
const COMMA = encodeI18nMessage('feature.dungeonRun.tale.comma');

/** What dice are shown by to the room: the pieces there are to tell of, and the words of the rules. */
export interface RollNames {
  /** The identifier of the piece somebody is, or an empty string for one the party do not know of. */
  readonly pieceOf: (id: string) => string;
  readonly isFoe: (id: string) => boolean;
  /** The words the dice are to carry to the whole room (see {@link RulesWords.said}). */
  readonly words: RulesWords;
}

/** What dice are rolled for, as a message each screen puts into its own language. */
export function rolledForWhat({ to, name, ability }: RollSeen, words: RulesWords): string {
  const what = name === '' ? '' : words.doing(name);
  switch (to) {
    case 'save':
      if (!ability || magicItemOf(name)?.sort === 'scroll') return what;
      return what === ''
        ? say('save', { ability: words.ability(ability) })
        : say('saveFrom', { what, ability: words.ability(ability) });
    case 'harm':
      return what === '' ? say('harm') : say('harmOf', { what });
    case 'disarm':
      return say('disarm', { what });
    case 'attack':
    case 'heal':
    case 'shield':
      return what === '' ? say(to) : what;
    default:
      return say(to);
  }
}

/** A roll as it is shown to the room, with nothing in it of those the party do not know of. */
export function shownRollOf(seen: RollSeen, { pieceOf, isFoe, words }: RollNames): ShownRoll {
  const { to, who, at, dice, plus, total, against, came, types = [] } = seen;
  return {
    who: pieceOf(who),
    at: at === undefined ? '' : pieceOf(at),
    isFoe: isFoe(who),
    dice,
    plus,
    total,
    ...(against === undefined ? {} : { against, isArmour: to === 'attack' }),
    ...(came ? { end: came } : isAmount(to) ? { end: to } : {}),
    of: amountOf(to, types, words),
  };
}

function isAmount(to: RollSeen['to']): to is 'harm' | 'heal' | 'shield' {
  return to === 'harm' || to === 'heal' || to === 'shield';
}

/** What so much of came of it, or nothing for a roll that tells whether something comes off. */
function amountOf(to: RollSeen['to'], types: NonNullable<RollSeen['types']>, words: RulesWords): string {
  if (!isAmount(to)) return '';
  if (to !== 'harm') return say(`of.${to}`);
  return say('of.harm', {
    kinds: encodeI18nList(
      types.map((type) => words.damage(type)),
      COMMA
    ),
  });
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`${GROUP}.${key}`, params);
}
