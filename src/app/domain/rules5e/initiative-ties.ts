import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, homeOf } from '@axe/domain/rules5e/battle';
import { orderOf, trailCallers } from '@axe/domain/rules5e/initiative';

/** What acting ahead of others with the same number is called. */
const FIRST = 'Act First';
/** How much less each one after another of those with the same number goes by, once it is settled who acts when. */
const APART = 0.1;

/**
 * Those with the highest number that several of the party rolled alike, foes with that number among them, in the order
 * they act in as it stands; nobody where no two of the party have the same. Those who act right after whoever called
 * them up are none of it.
 */
export function tiedOf(battle: Pick<Battle, 'fighters'>): Fighter[] {
  const own = orderOf(battle).filter((one) => !one.follows);
  const first = own.find((one) => isOfParty(one) && own.some((other) => isTiedWith(one, other)));
  return first ? own.filter(({ initiative }) => initiative === first.initiative) : [];
}

/**
 * Has the party say in what order those of them act who rolled the same (see {@link tiedOf}), one after another till
 * there is but one left: whoever of them is played is asked who acts first, and where nobody is, or none is named, they
 * act as they would have. Foes keep the places they have among them, as the game master has it. Each then goes by a
 * little less than the one before, for the order to hold.
 */
export function settleTie(battle: Battle): Beat[] {
  const tied = tiedOf(battle);
  const [first] = tied;
  if (!first) return [];
  const total = first.initiative;
  const left = tied.filter(isOfParty);
  const before = left.map(({ id }) => id);
  const chosen: Fighter[] = [];
  while (left.length > 0) chosen.push(...left.splice(left.indexOf(nextOf(battle, left, total)), 1));
  const after = chosen.map(({ id }) => id);
  const apart = Math.min(APART, 1 / tied.length);
  tied.forEach((one, at) => {
    const who = isOfParty(one) ? chosen.shift()! : one;
    who.initiative = Math.round((total - at * apart) * 1000) / 1000;
  });
  trailCallers(battle.fighters);
  return after.every((id, at) => id === before[at]) ? [] : [{ is: 'tied', who: after[0], order: after }];
}

/** Who of some with the same number acts first, as the first of them that is played has it. */
function nextOf(battle: Battle, left: readonly Fighter[], total: number): Fighter {
  const [first, ...others] = left;
  if (others.length < 1) return first;
  const asked = left.find((one) => battle.asking && !battle.asking.byItself(one)) ?? first;
  const about = { is: 'ties', who: asked.id, at: first.id, total } as const;
  const offered = others.map(({ id }): AskOption => ({ id, name: FIRST, who: id }));
  const pick = decide(battle, asked, about, offered, () => PASS);
  return others.find(({ id }) => id === pick) ?? first;
}

function isOfParty(fighter: Fighter): boolean {
  return homeOf(fighter) === 'party';
}

function isTiedWith(one: Fighter, other: Fighter): boolean {
  return one !== other && isOfParty(other) && one.initiative === other.initiative;
}
